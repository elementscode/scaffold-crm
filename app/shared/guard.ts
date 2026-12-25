import { AccountingInvoicesAction } from "@elements/accounting-invoices/models";
import { AccountingLedgerAction } from "@elements/accounting-ledger/models";
import * as auth from "@elements/auth";
import { AuthAction, hasEveryRole } from "@elements/auth/models";
import { CrmActivitiesAction } from "@elements/crm-activities/models";
import type { CrmActivitiesRequest } from "@elements/crm-activities/models";
import * as crmDeals from "@elements/crm-deals";
import { CrmDealsAction, DealsScope } from "@elements/crm-deals/models";
import type { DealsRequest } from "@elements/crm-deals/models";
import { EmailAction } from "@elements/email/models";
import { MetricsSalesAction } from "@elements/metrics-sales/models";
import type { SalesRequest } from "@elements/metrics-sales/models";
import { WorkChatAction } from "@elements/work-chat/models";
import { WorkClientsAction } from "@elements/work-clients/models";
import type { WorkClientsRequest } from "@elements/work-clients/models";
import { TaskChange, WorkTasksAction } from "@elements/work-tasks/models";
import type { WorkTasksRequest } from "@elements/work-tasks/models";
import { ADMIN, MANAGER, SALES } from "./access";
import { findCompany, peopleByIds } from "./directory";
import { COMPANY, DEAL, PERSON } from "./links";

/*
 * Who may do what, for every package the app installs. Each package tells
 * its authorize hook the action a person is taking, and the table for that
 * package gives the roles the action requires. A user needs every role in
 * the list. auth.requireRoles throws AuthError (401) when nobody is
 * signed in and ForbiddenError (403) when a role is missing.
 *
 * To change who may do something, change its row. A new action in a package
 * is a type error here until it has a row.
 *
 * Five packages decide by the record as well as by the role. A rep reads
 * every deal, company, person, task and timeline, and changes the deals and
 * companies they own, the tasks on them and the activities they logged, and
 * sets the status of a task assigned to them. A rep sees their own sales
 * numbers. A manager changes everyone's records and sees the team's
 * numbers. Their hooks are the functions after the tables, and each
 * compares a record's owner with the signed-in user the role check
 * returned.
 */

/* Everyone in sales sees every deal, so a rep can look at a teammate's
   pipeline. Changing a deal is decided by its owner in authorizeCrmDeals. */
const CRM_DEALS: Record<CrmDealsAction, string[]> = {
  [CrmDealsAction.Read]: SALES,
  [CrmDealsAction.ManageDeals]: SALES,
  [CrmDealsAction.ManagePipelines]: ADMIN,
  [CrmDealsAction.Export]: MANAGER,
};

/* Everyone in sales reads every timeline and the team's feed and logs what
   they did. Changing an entry is decided by who logged it in
   authorizeCrmActivities. */
const CRM_ACTIVITIES: Record<CrmActivitiesAction, string[]> = {
  [CrmActivitiesAction.Read]: SALES,
  [CrmActivitiesAction.ReadAll]: SALES,
  [CrmActivitiesAction.Log]: SALES,
  [CrmActivitiesAction.Change]: SALES,
  [CrmActivitiesAction.ManageOutcomes]: ADMIN,
};

/* Everyone in sales reads and writes the conversation on any record. A
   manager deletes another person's message. */
const WORK_CHAT: Record<WorkChatAction, string[]> = {
  [WorkChatAction.Read]: SALES,
  [WorkChatAction.Post]: SALES,
  [WorkChatAction.Moderate]: MANAGER,
};

/* Everyone in sales opens the forecast and the metrics. A manager sees the
   team's numbers and a rep their own: app/shared/sales/scope.ts limits the
   pages to the rep's deals, and authorizeMetricsSales refuses a rep any
   other page. */
const METRICS_SALES: Record<MetricsSalesAction, string[]> = {
  [MetricsSalesAction.Read]: SALES,
};

/* Everyone in sales sees the companies and their people, and the deal and
   task forms search them. Changing a company is decided by its owner in
   authorizeWorkClients. A manager exports them and imports a file of
   them. */
const WORK_CLIENTS: Record<WorkClientsAction, string[]> = {
  [WorkClientsAction.Read]: SALES,
  [WorkClientsAction.Manage]: SALES,
  [WorkClientsAction.ReadAmounts]: SALES,
  [WorkClientsAction.Export]: MANAGER,
  [WorkClientsAction.Import]: MANAGER,

  // A lead comes from the public site's form, whose visitor is not signed
  // in: authorizeWorkClients allows it before it asks for a role.
  [WorkClientsAction.CreateLead]: [],
};

/* Everyone in sales sees the tasks. Changing a task is decided by its
   record's owner and its assignee in authorizeWorkTasks. The app uses no
   projects, time or rates, which stay with a manager. */
const WORK_TASKS: Record<WorkTasksAction, string[]> = {
  [WorkTasksAction.Read]: SALES,
  [WorkTasksAction.ManageTasks]: SALES,
  [WorkTasksAction.LogTime]: MANAGER,
  [WorkTasksAction.ManageProjects]: MANAGER,
  [WorkTasksAction.ManageTime]: MANAGER,
  [WorkTasksAction.Bill]: MANAGER,
};

/* The invoices and the books are for a manager. */
const ACCOUNTING_INVOICES: Record<AccountingInvoicesAction, string[]> = {
  [AccountingInvoicesAction.Read]: MANAGER,
  [AccountingInvoicesAction.Manage]: MANAGER,
  [AccountingInvoicesAction.Send]: MANAGER,
  [AccountingInvoicesAction.RecordPayment]: MANAGER,
  [AccountingInvoicesAction.Void]: MANAGER,
};

const LEDGER: Record<AccountingLedgerAction, string[]> = {
  [AccountingLedgerAction.Read]: MANAGER,
  [AccountingLedgerAction.Post]: MANAGER,
  [AccountingLedgerAction.ManageAccounts]: MANAGER,
  [AccountingLedgerAction.Approve]: MANAGER,
  [AccountingLedgerAction.ManageRules]: MANAGER,
  [AccountingLedgerAction.Verify]: MANAGER,
  [AccountingLedgerAction.Close]: MANAGER,
};

/* The users, the log of every email the app sent and the addresses no mail goes to are for an admin. */
const AUTH: Record<AuthAction, string[]> = {
  [AuthAction.ReadUsers]: ADMIN,
  [AuthAction.ManageRoles]: ADMIN,
};

const EMAIL: Record<EmailAction, string[]> = {
  [EmailAction.ReadLog]: ADMIN,
  [EmailAction.ManageSuppressions]: ADMIN,
};

/** True when the signed-in person holds every role of a list. It never throws. @server */
export function holds(roles: string[]): boolean {
  const user = auth.currentUser();

  return user !== undefined && hasEveryRole(user.roles, roles);
}

/** True for a signed-in sales manager. @server */
export function isManager(): boolean {
  return holds(MANAGER);
}

/*
 * A package allows an action only when its authorize hook returns true.
 * Each function below returns true after the role check passes, and the
 * role check throws when it does not.
 */

/**
 * The deals' hook. Everyone in sales reads every deal: the board and the
 * table of everyone's deals, and one deal's page. A manager changes every
 * deal and exports them. A rep changes a deal they own and a deal nobody
 * owns, and gives a deal only to themselves: the package asks once with the
 * owner a deal has and once with its new owner. It answers false where the
 * role check passed and the deal is another person's, because the package
 * also asks it which buttons to show.
 *
 * The role check comes first and throws for a person who is not signed in,
 * so nothing after it runs for nobody. A change is allowed only for a
 * request about one deal (DealsScope.One), where a null owner means a deal
 * nobody owns. The owner is compared with the id of the signed-in user the
 * check returned, never with an id the request carries, so the comparison
 * is between a deal's owner and a real person.
 *
 * @server
 */
export function authorizeCrmDeals(action: CrmDealsAction, about: DealsRequest): boolean {
  const user = auth.requireRoles(CRM_DEALS[action]);

  if (action !== CrmDealsAction.ManageDeals || hasEveryRole(user.roles, MANAGER)) {
    return true;
  }

  if (about.scope !== DealsScope.One) {
    return false;
  }

  return about.ownerUserId === null || about.ownerUserId === user.id;
}

/**
 * The activities' hook. A manager changes every entry, and a rep the
 * entries they logged or did.
 *
 * @server
 */
export function authorizeCrmActivities(action: CrmActivitiesAction, about: CrmActivitiesRequest): boolean {
  const user = auth.requireRoles(CRM_ACTIVITIES[action]);

  if (action !== CrmActivitiesAction.Change || isManager()) {
    return true;
  }

  return about.activity?.loggedByUserId === user.id || about.activity?.doneByUserId === user.id;
}

/** @server */
export function authorizeWorkChat(action: WorkChatAction): boolean {
  auth.requireRoles(WORK_CHAT[action]);

  return true;
}

/**
 * The metrics' hook. A manager opens every page: the team's numbers and any
 * one owner's. A rep opens a page of their own numbers and no other:
 * about.ownerId is the owner the route limited the page to, and null is a
 * page of everyone's deals.
 *
 * @server
 */
export function authorizeMetricsSales(action: MetricsSalesAction, about: SalesRequest): boolean {
  const user = auth.requireRoles(METRICS_SALES[action]);

  return hasEveryRole(user.roles, MANAGER) || about.ownerId === user.id;
}

/**
 * The companies' hook. Anyone may send the public site's "Talk to sales"
 * form, signed in or not, and that is all a visitor may do.
 *
 * Everyone in sales reads every company and person. A manager changes any
 * company, adds one for any owner and gives one to an owner. A rep changes
 * a company they own and its people, and adds a company they own:
 * about.client is the stored company, or the company a person is about to
 * add, which has a null id and the owner it would be stored with. The
 * package asks a second time about a stored company with its new owner. So
 * a rep gives a company, new or stored, to nobody else and to no one.
 * about.client is null for a list, where the page asks whether to draw its
 * Add button.
 *
 * @server
 */
export function authorizeWorkClients(action: WorkClientsAction, about: WorkClientsRequest): boolean {
  if (action === WorkClientsAction.CreateLead) {
    return true;
  }

  const user = auth.requireRoles(WORK_CLIENTS[action]);

  if (action !== WorkClientsAction.Manage || hasEveryRole(user.roles, MANAGER)) {
    return true;
  }

  if (about.client === null) {
    return true;
  }

  return about.client.ownerUserId === user.id;
}

/* The record a task is about, as the tasks' hook decides by it: the company
   the record belongs to and the person who owns the record. */
interface TaskRecord {
  companyId: string | null;
  ownerUserId: string | null;
}

/* A record that is gone, or of a kind the app has no page for. */
const NO_RECORD: TaskRecord = { companyId: null, ownerUserId: null };

/* A company as the record of a task. */
function companyRecord(id: string | null): TaskRecord {
  const company = id === null ? null : findCompany(id);

  return company === null ? NO_RECORD : { companyId: company.id, ownerUserId: company.ownerUserId };
}

/* The record a task is about, read from the stored record its subject
   names and never from the company the request says the task is filed
   under: a deal with its company and its owner, a company with its owner, or
   a person's company with that company's owner. A task with no subject is
   about the company it is filed under. */
function taskRecord(about: WorkTasksRequest): TaskRecord {
  if (about.subject === null) {
    return companyRecord(about.clientId);
  }

  try {
    switch (about.subject.kind) {
      case DEAL: {
        const deal = crmDeals.findDeal(about.subject.id);

        return { companyId: deal.companyId, ownerUserId: deal.ownerUserId };
      }

      case COMPANY:
        return companyRecord(about.subject.id);

      case PERSON:
        return companyRecord(peopleByIds([about.subject.id])[0]?.companyId ?? null);

      default:
        return NO_RECORD;
    }
  } catch {
    return NO_RECORD;
  }
}

/* True when a request files a task under a company that is not the company
   of the record the task is about. A deal with no company has none to
   compare, and its task is then filed under a company the person owns. */
function filedElsewhere(about: WorkTasksRequest, record: TaskRecord, userId: string): boolean {
  if (about.clientId === null || about.clientId === record.companyId) {
    return false;
  }

  return record.companyId !== null || findCompany(about.clientId)?.ownerUserId !== userId;
}

/**
 * The tasks' hook. Everyone in sales reads every task. A manager changes
 * any task. A rep changes the tasks of a record they own in any way, and
 * adds tasks to it: a task on a deal is the deal owner's, and a task on a
 * company or a person is the company owner's. On a task that is assigned to
 * them on another person's record a rep sets the status and nothing else,
 * which is how they complete it: about.change is TaskChange.Status for a
 * request that changes the status alone, and the package works that out
 * from the stored task. Their rename, their reassignment, their move to
 * another record and a task they add there are refused.
 *
 * The owner is read from the record about.subject names, and about.clientId
 * decides nothing: a browser sends both, so a request that names another
 * rep's record and files the task under the rep's own company is refused,
 * as is any new task or edit whose company is not the record's company. A
 * request that sets a status alone is about a stored task, whose record and
 * company the package read from its row, and a page's question writes
 * nothing, so neither is compared.
 *
 * about.change is null when a page asks whether to draw its controls, and
 * no write asks that way. The tasks page names no record and no company and
 * is told yes, and each write from it is then decided by the stored task.
 * The page of one task assigned to the rep is told yes, because its one
 * answer draws the status with the other fields: the save of a status goes
 * through, and the save of any other field is refused here.
 *
 * @server
 */
export function authorizeWorkTasks(action: WorkTasksAction, about: WorkTasksRequest): boolean {
  const user = auth.requireRoles(WORK_TASKS[action]);

  if (action !== WorkTasksAction.ManageTasks || hasEveryRole(user.roles, MANAGER)) {
    return true;
  }

  if (about.change === null && about.subject === null && about.clientId === null) {
    return true;
  }

  const record = taskRecord(about);
  const statusAlone = about.change === TaskChange.Status;
  const writesRecord = about.change === TaskChange.Add || about.change === TaskChange.Edit;

  if (writesRecord && filedElsewhere(about, record, user.id)) {
    return false;
  }

  if (record.ownerUserId === user.id) {
    return true;
  }

  if (about.assigneeUserId !== user.id) {
    return false;
  }

  return statusAlone || about.change === null;
}

/** @server */
export function authorizeAccountingInvoices(action: AccountingInvoicesAction): boolean {
  auth.requireRoles(ACCOUNTING_INVOICES[action]);

  return true;
}

/** @server */
export function authorizeAccountingLedger(action: AccountingLedgerAction): boolean {
  auth.requireRoles(LEDGER[action]);

  return true;
}

/** @server */
export function authorizeAuth(action: AuthAction): boolean {
  auth.requireRoles(AUTH[action]);

  return true;
}

/** @server */
export function authorizeEmail(action: EmailAction): boolean {
  auth.requireRoles(EMAIL[action]);

  return true;
}

/*
 * The checks a route makes itself. Every route that is not in the PUBLIC
 * list of routes.ts calls one of these as its first line: requireSales for
 * a page of the sales application and requireSignedIn for a page every
 * signed-in person has. The middleware in app/routes.ts sends a person who
 * is not signed in to the sign-in page, and the route's own check is what
 * refuses.
 */

/** @server */
export function requireSignedIn(): void {
  auth.requireUser();
}

/** @server */
export function requireSales(): void {
  auth.requireRoles(SALES);
}

/** @server */
export function requireManager(): void {
  auth.requireRoles(MANAGER);
}

/**
 * True when the signed-in person has every role the ledger's table lists
 * for an action. It never throws, so a page of another package asks it
 * whether to show what a record did to the books.
 *
 * @server
 */
export function mayLedger(action: AccountingLedgerAction): boolean {
  return holds(LEDGER[action]);
}

/**
 * True when the signed-in person may make an invoice void. It never throws.
 * A won deal opened again makes its sent invoice void, so
 * app/shared/sales/cash.ts asks here before it does.
 *
 * @server
 */
export function mayVoidInvoices(): boolean {
  return holds(ACCOUNTING_INVOICES[AccountingInvoicesAction.Void]);
}

/** True when the signed-in person may open the invoices. It never throws. @server */
export function mayReadInvoices(): boolean {
  return holds(ACCOUNTING_INVOICES[AccountingInvoicesAction.Read]);
}
