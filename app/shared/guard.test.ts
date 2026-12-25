import { test, equal, throws } from "@elements/app";
import { AccountingInvoicesAction } from "@elements/accounting-invoices/models";
import { AccountingLedgerAction } from "@elements/accounting-ledger/models";
import * as auth from "@elements/auth";
import { AuthAction } from "@elements/auth/models";
import { CrmActivitiesAction } from "@elements/crm-activities/models";
import { CrmDealsAction, DealsScope } from "@elements/crm-deals/models";
import type { DealsRequest } from "@elements/crm-deals/models";
import { EmailAction } from "@elements/email/models";
import { MetricsSalesAction } from "@elements/metrics-sales/models";
import { WorkChatAction } from "@elements/work-chat/models";
import { WorkClientsAction } from "@elements/work-clients/models";
import type { Client, ProposedClient, WorkClientsRequest } from "@elements/work-clients/models";
import { TaskChange, WorkTasksAction } from "@elements/work-tasks/models";
import type { WorkTasksRequest } from "@elements/work-tasks/models";
import {
  authorizeAccountingInvoices,
  authorizeAccountingLedger,
  authorizeAuth,
  authorizeCrmActivities,
  authorizeCrmDeals,
  authorizeEmail,
  authorizeMetricsSales,
  authorizeWorkChat,
  authorizeWorkClients,
  authorizeWorkTasks,
  isManager,
  mayLedger,
  mayReadInvoices,
  requireManager,
  requireSales,
} from "./guard";
import { landingFor } from "./routes";

const OTHER = "0195f3a0-0000-7000-8000-00000000000a";

/* Creates a user with some roles, signs in as them and returns their id. */
function signInWith(roles: string[]): string {
  const user = auth.createUser({ email: `${roles.join("-") || "none"}@example.com`, name: "Test", roles });

  auth.signIn(user.id);

  return user.id;
}

function statusOf(call: () => unknown): number | undefined {
  return (throws(call) as Error & { statusCode?: number }).statusCode;
}

/* What the deals package asks about one deal with an owner, and about a page of many deals. */
function one(userId: string, ownerUserId: string | null): DealsRequest {
  return { userId, ownerUserId, scope: DealsScope.One };
}

function many(userId: string, ownerUserId: string | null): DealsRequest {
  return { userId, ownerUserId, scope: DealsScope.Many };
}

/* What the companies package asks about a stored company with an owner, and about a list or a new company. */
function company(userId: string | null, ownerUserId: string | null): WorkClientsRequest {
  return { userId, client: { id: OTHER, ownerUserId } as Client };
}

function noCompany(userId: string | null): WorkClientsRequest {
  return { userId, client: null };
}

/* What the tasks package asks about a page of every task. */
function everyTask(userId: string): WorkTasksRequest {
  return { userId, subject: null, clientId: null, assigneeUserId: null, change: null };
}

test("who may do what", () => {
  test("nobody signed in is refused with 401", () => {
    equal(statusOf(() => requireSales()), 401);
    equal(statusOf(() => authorizeCrmDeals(CrmDealsAction.Read, many(OTHER, null))), 401);
    equal(statusOf(() => authorizeCrmDeals(CrmDealsAction.ManageDeals, one(OTHER, null))), 401);
    equal(statusOf(() => authorizeAccountingLedger(AccountingLedgerAction.Read)), 401);
    equal(statusOf(() => authorizeMetricsSales(MetricsSalesAction.Read, { ownerId: null })), 401);
    equal(statusOf(() => authorizeMetricsSales(MetricsSalesAction.Read, { ownerId: OTHER })), 401);
    equal(statusOf(() => authorizeWorkTasks(WorkTasksAction.ManageTasks, everyTask(OTHER))), 401);
    equal(isManager(), false);
  });

  test("a signed-in user with no role is refused the sales application with 403", () => {
    const me = signInWith([]);

    equal(statusOf(() => requireSales()), 403);
    equal(statusOf(() => authorizeWorkChat(WorkChatAction.Read)), 403);
    equal(statusOf(() => authorizeCrmDeals(CrmDealsAction.ManageDeals, one(me, me))), 403);
    equal(statusOf(() => authorizeWorkClients(WorkClientsAction.Manage, company(me, me))), 403);
    equal(statusOf(() => authorizeWorkTasks(WorkTasksAction.ManageTasks, everyTask(me))), 403);
    equal(statusOf(() => authorizeMetricsSales(MetricsSalesAction.Read, { ownerId: me })), 403);
    equal(landingFor([]), "/");
  });

  test("anyone sends the public site's form, and a visitor may do nothing else with the companies", () => {
    equal(authorizeWorkClients(WorkClientsAction.CreateLead, noCompany(null)), true);
    equal(statusOf(() => authorizeWorkClients(WorkClientsAction.Read, noCompany(null))), 401);
    equal(statusOf(() => authorizeWorkClients(WorkClientsAction.Manage, noCompany(null))), 401);

    // A visitor and a company nobody owns: no owner on either side, and still refused.
    equal(statusOf(() => authorizeWorkClients(WorkClientsAction.Manage, company(null, null))), 401);
  });

  test("a rep is refused the export and the import of companies, and a manager does both", () => {
    const rep = signInWith(["sales"]);

    equal(statusOf(() => authorizeWorkClients(WorkClientsAction.Export, noCompany(rep))), 403);
    equal(statusOf(() => authorizeWorkClients(WorkClientsAction.Import, noCompany(rep))), 403);

    const manager = signInWith(["sales", "manager"]);

    equal(authorizeWorkClients(WorkClientsAction.Export, noCompany(manager)), true);
    equal(authorizeWorkClients(WorkClientsAction.Import, noCompany(manager)), true);
  });

  test("a rep sees every deal and changes their own and unowned ones", () => {
    const me = signInWith(["sales"]);

    requireSales();
    equal(authorizeCrmDeals(CrmDealsAction.Read, one(me, OTHER)), true);
    equal(authorizeCrmDeals(CrmDealsAction.Read, many(me, null)), true);
    equal(authorizeCrmDeals(CrmDealsAction.Read, many(me, OTHER)), true);
    equal(authorizeCrmDeals(CrmDealsAction.ManageDeals, one(me, me)), true);
    equal(authorizeCrmDeals(CrmDealsAction.ManageDeals, one(me, null)), true);
    equal(authorizeCrmDeals(CrmDealsAction.ManageDeals, one(me, OTHER)), false);

    // A change is of one deal: a request about many deals changes none,
    // and its null owner is everyone's deals, not a deal nobody owns.
    equal(authorizeCrmDeals(CrmDealsAction.ManageDeals, many(me, null)), false);
    equal(authorizeCrmDeals(CrmDealsAction.ManageDeals, many(me, me)), false);

    equal(statusOf(() => authorizeCrmDeals(CrmDealsAction.ManagePipelines, many(me, null))), 403);
    equal(statusOf(() => authorizeCrmDeals(CrmDealsAction.Export, many(me, null))), 403);
    equal(statusOf(() => authorizeCrmDeals(CrmDealsAction.Export, many(me, me))), 403);
  });

  test("a rep reads every company, changes the ones they own and adds one", () => {
    const me = signInWith(["sales"]);

    equal(authorizeWorkClients(WorkClientsAction.Read, noCompany(me)), true);
    equal(authorizeWorkClients(WorkClientsAction.Read, company(me, OTHER)), true);
    equal(authorizeWorkClients(WorkClientsAction.Manage, company(me, me)), true);
    equal(authorizeWorkClients(WorkClientsAction.Manage, noCompany(me)), true);
    equal(authorizeWorkClients(WorkClientsAction.Manage, company(me, OTHER)), false);
    equal(authorizeWorkClients(WorkClientsAction.Manage, company(me, null)), false);

    // The owner is compared with the signed-in person, never with the id
    // the request carries.
    equal(authorizeWorkClients(WorkClientsAction.Manage, company(OTHER, OTHER)), false);
    equal(authorizeWorkClients(WorkClientsAction.Manage, company(null, null)), false);

    const absent = { userId: undefined, client: { ownerUserId: undefined } } as unknown as WorkClientsRequest;

    equal(authorizeWorkClients(WorkClientsAction.Manage, absent), false);
  });

  test("a rep logs activities, changes the ones they logged, and uses the tasks and the chat", () => {
    const me = signInWith(["sales"]);
    const mine = { loggedByUserId: me, doneByUserId: me };
    const theirs = { loggedByUserId: OTHER, doneByUserId: OTHER };

    equal(authorizeCrmActivities(CrmActivitiesAction.Read, {}), true);
    equal(authorizeCrmActivities(CrmActivitiesAction.ReadAll, {}), true);
    equal(authorizeCrmActivities(CrmActivitiesAction.Log, {}), true);
    equal(authorizeCrmActivities(CrmActivitiesAction.Change, { activity: mine }), true);
    equal(authorizeCrmActivities(CrmActivitiesAction.Change, { activity: theirs }), false);
    equal(authorizeCrmActivities(CrmActivitiesAction.Change, {}), false);
    equal(statusOf(() => authorizeCrmActivities(CrmActivitiesAction.ManageOutcomes, {})), 403);

    equal(authorizeWorkTasks(WorkTasksAction.Read, everyTask(me)), true);
    equal(authorizeWorkTasks(WorkTasksAction.ManageTasks, everyTask(me)), true);
    authorizeWorkChat(WorkChatAction.Read);
    authorizeWorkChat(WorkChatAction.Post);

    equal(statusOf(() => authorizeWorkChat(WorkChatAction.Moderate)), 403);
    equal(statusOf(() => authorizeWorkTasks(WorkTasksAction.Bill, everyTask(me))), 403);
  });

  test("a rep is refused a task of a record that is gone or that nobody owns, and on one assigned to them sets the status alone", () => {
    const me = signInWith(["sales"]);
    const gone = { kind: "deal", id: OTHER };
    const unassigned = { userId: me, subject: gone, clientId: OTHER, assigneeUserId: null };
    const assigned = { userId: me, subject: gone, clientId: OTHER, assigneeUserId: me };
    const everyChange = [null, TaskChange.Add, TaskChange.Status, TaskChange.Edit];

    for (const change of everyChange) {
      equal(authorizeWorkTasks(WorkTasksAction.ManageTasks, { ...unassigned, change }), false, String(change));
      equal(authorizeWorkTasks(WorkTasksAction.ManageTasks, { ...unassigned, subject: null, change }), false, String(change));

      // The assignee is compared with the signed-in person, never with the id the request carries.
      equal(
        authorizeWorkTasks(WorkTasksAction.ManageTasks, { ...unassigned, userId: OTHER, assigneeUserId: OTHER, change }),
        false,
        String(change),
      );
    }

    // A task assigned to them: the status, and the page's question whether to draw its controls.
    equal(authorizeWorkTasks(WorkTasksAction.ManageTasks, { ...assigned, change: TaskChange.Status }), true);
    equal(authorizeWorkTasks(WorkTasksAction.ManageTasks, { ...assigned, change: null }), true);
    equal(authorizeWorkTasks(WorkTasksAction.ManageTasks, { ...assigned, change: TaskChange.Edit }), false);
    equal(authorizeWorkTasks(WorkTasksAction.ManageTasks, { ...assigned, change: TaskChange.Add }), false);

    // A write that names no record and no company, as for an id no task has, is not the tasks page asking.
    equal(authorizeWorkTasks(WorkTasksAction.ManageTasks, { ...everyTask(me), change: TaskChange.Edit }), false);
    equal(authorizeWorkTasks(WorkTasksAction.ManageTasks, { ...everyTask(me), change: TaskChange.Status }), false);
  });

  test("a rep adds a company they own, and none for another person or for nobody", () => {
    const me = signInWith(["sales"]);

    const proposed = (ownerUserId: string | null): WorkClientsRequest => {
      return { userId: me, client: { id: null, createdAt: null, updatedAt: null, ownerUserId } as ProposedClient };
    };

    equal(authorizeWorkClients(WorkClientsAction.Manage, proposed(me)), true);
    equal(authorizeWorkClients(WorkClientsAction.Manage, proposed(OTHER)), false);
    equal(authorizeWorkClients(WorkClientsAction.Manage, proposed(null)), false);

    const manager = signInWith(["sales", "manager"]);

    equal(authorizeWorkClients(WorkClientsAction.Manage, { ...proposed(OTHER), userId: manager }), true);
    equal(authorizeWorkClients(WorkClientsAction.Manage, { ...proposed(null), userId: manager }), true);
  });

  test("a rep opens the forecast for their own deals and is refused the team's numbers, the invoices, the books, the users and the email pages", () => {
    const me = signInWith(["sales"]);

    equal(isManager(), false);
    equal(mayReadInvoices(), false);
    equal(mayLedger(AccountingLedgerAction.Read), false);
    equal(statusOf(() => requireManager()), 403);
    equal(authorizeMetricsSales(MetricsSalesAction.Read, { ownerId: me }), true);
    equal(authorizeMetricsSales(MetricsSalesAction.Read, { ownerId: null }), false);
    equal(authorizeMetricsSales(MetricsSalesAction.Read, { ownerId: OTHER }), false);
    equal(authorizeMetricsSales(MetricsSalesAction.Read, {} as { ownerId: string | null }), false);
    equal(statusOf(() => authorizeAccountingInvoices(AccountingInvoicesAction.Read)), 403);
    equal(statusOf(() => authorizeAccountingLedger(AccountingLedgerAction.Read)), 403);
    equal(statusOf(() => authorizeAuth(AuthAction.ReadUsers)), 403);
    equal(statusOf(() => authorizeEmail(EmailAction.ReadLog)), 403);
  });

  test("a manager changes everyone's deals, companies, tasks and activities and opens the forecast, the invoices and the books", () => {
    const me = signInWith(["sales", "manager"]);

    equal(isManager(), true);
    equal(authorizeCrmDeals(CrmDealsAction.ManageDeals, one(me, OTHER)), true);
    equal(authorizeCrmDeals(CrmDealsAction.Export, many(me, null)), true);
    equal(authorizeCrmActivities(CrmActivitiesAction.Change, { activity: { loggedByUserId: OTHER, doneByUserId: OTHER } }), true);
    equal(authorizeWorkClients(WorkClientsAction.Manage, company(me, OTHER)), true);
    equal(authorizeWorkClients(WorkClientsAction.Manage, company(me, null)), true);
    equal(authorizeWorkTasks(WorkTasksAction.ManageTasks, { userId: me, subject: null, clientId: OTHER, assigneeUserId: OTHER, change: null }), true);
    equal(authorizeMetricsSales(MetricsSalesAction.Read, { ownerId: null }), true);
    equal(authorizeMetricsSales(MetricsSalesAction.Read, { ownerId: OTHER }), true);

    authorizeWorkChat(WorkChatAction.Moderate);
    authorizeAccountingInvoices(AccountingInvoicesAction.Send);
    authorizeAccountingInvoices(AccountingInvoicesAction.RecordPayment);
    authorizeAccountingLedger(AccountingLedgerAction.Post);
    authorizeAccountingLedger(AccountingLedgerAction.Verify);

    equal(mayReadInvoices(), true);
    equal(mayLedger(AccountingLedgerAction.Read), true);
  });

  test("a manager is refused the pipelines, the outcomes, the users and the email pages", () => {
    const me = signInWith(["sales", "manager"]);

    equal(statusOf(() => authorizeCrmDeals(CrmDealsAction.ManagePipelines, many(me, null))), 403);
    equal(statusOf(() => authorizeCrmActivities(CrmActivitiesAction.ManageOutcomes, {})), 403);
    equal(statusOf(() => authorizeAuth(AuthAction.ManageRoles)), 403);
    equal(statusOf(() => authorizeEmail(EmailAction.ManageSuppressions)), 403);
  });

  test("an admin manages the pipelines, the outcomes, the users and the email pages", () => {
    const me = signInWith(["sales", "manager", "admin"]);

    equal(authorizeCrmDeals(CrmDealsAction.ManagePipelines, many(me, null)), true);
    equal(authorizeCrmActivities(CrmActivitiesAction.ManageOutcomes, {}), true);
    authorizeAuth(AuthAction.ReadUsers);
    authorizeAuth(AuthAction.ManageRoles);
    authorizeEmail(EmailAction.ReadLog);
    authorizeEmail(EmailAction.ManageSuppressions);
  });

  test("an admin who is not a manager manages settings and is refused the books", () => {
    signInWith(["sales", "admin"]);

    authorizeAuth(AuthAction.ReadUsers);
    equal(statusOf(() => authorizeAccountingLedger(AccountingLedgerAction.Read)), 403);
  });

  test("a sign in lands in the sales application, and a user with no role on the public site", () => {
    equal(landingFor(["sales"]), "/b");
    equal(landingFor(["sales", "manager", "admin"]), "/b");
    equal(landingFor([]), "/");
  });
});
