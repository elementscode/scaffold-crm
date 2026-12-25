import { ForbiddenError, Request, Response, db, equal, session, test, throws, uuidv7 } from "@elements/app";
import * as accountingInvoices from "@elements/accounting-invoices";
import { InvoiceStatus, PaymentMethod } from "@elements/accounting-invoices/models";
import * as ledger from "@elements/accounting-ledger";
import * as auth from "@elements/auth";
import * as crmActivities from "@elements/crm-activities";
import { ActivityKind, localStamp, stampDay, stampTime } from "@elements/crm-activities/models";
import type { TimelineEntry } from "@elements/crm-activities/models";
import * as crmDeals from "@elements/crm-deals";
import dealsLoad from "@elements/crm-deals/pages/deals";
import { DealStatus } from "@elements/crm-deals/models";
import type { Deal } from "@elements/crm-deals/models";
import forecastLoad from "@elements/metrics-sales/pages/forecast";
import overviewLoad from "@elements/metrics-sales/pages/overview";
import teamLoad from "@elements/metrics-sales/pages/team";
import * as workClients from "@elements/work-clients";
import clientsLoad from "@elements/work-clients/pages/clients";
import * as workTasks from "@elements/work-tasks";
import { TaskStatus } from "@elements/work-tasks/models";
import type { ListedTask, Task } from "@elements/work-tasks/models";
import dealRoute from "#app/pages/deals/deal";
import teamRoute from "#app/pages/sales/team";
import { COMPANY, DEAL, PERSON } from "./links";
import { invoiceOfDeal } from "./sales/cash";
import { metricsScope } from "./sales/scope";
import { COMPANY_PAGES } from "./sales/words";

/*
 * What a rep, a manager and the owner may do to a record, through the same
 * rpc functions, live lists and page loads the browser calls. Every test
 * makes its own people and records, and its changes are undone when it
 * ends.
 */

let made = 0;

/* A new user with some roles. Returns their id. */
function person(roles: string[]): string {
  made += 1;

  return auth.createUser({
    email: `records-${made}-${Date.now()}@example.test`,
    name: `Records Test ${made}`,
    roles,
  }).id;
}

/* The status of the error a call throws. A call that returns fails the test. */
function statusOf(call: () => unknown): number | undefined {
  return (throws(call) as Error & { statusCode?: number }).statusCode;
}

/* A company of the directory with an owner, written as the companies package stores one. */
function company(name: string, ownerUserId: string | null, lifecycle: string = "customer"): string {
  return db.query<{ id: string }>`
    insert into workClients.clients (
      name,
      billingEmail,
      defaultRateCents,
      lifecycle,
      ownerUserId
    ) values (
      ${name},
      'ap@example.com',
      0,
      ${lifecycle},
      ${ownerUserId}::uuid
    )
    returning id
  `.firstOrThrow("the company was not inserted").id;
}

/* A deal of an owner, written by the server as a seed writes one. */
function deal(name: string, ownerUserId: string | null, companyId: string): Deal {
  return crmDeals.recordDeal({ name, amountCents: 500000, ownerUserId, companyId });
}

/* A task about a deal, written by the server. */
function taskOn(dealId: string, companyId: string, assigneeUserId: string | null, title: string): Task {
  return workTasks.recordTask({
    clientId: companyId,
    subject: { kind: DEAL, id: dealId },
    title,
    assigneeUserId,
    billable: false,
  });
}

/* A request for a page, with a query. */
function request(query: string = ""): Request {
  const url = `/b/x${query}`;

  return {
    method: "GET",
    url,
    originalUrl: url,
    parsedUrl: new URL(url, "http://localhost"),
    headers: {},
    params: {},
    path: {},
    query: Object.fromEntries(new URL(url, "http://localhost").searchParams),
  } as unknown as Request;
}

const RESPONSE = {} as Response;

/* The last day the books have, so a balance counts every entry. */
const ALWAYS = "2199-12-31";

/* What a call throws when it throws a ForbiddenError with no words of its own, and null otherwise. */
function refusal(call: () => unknown): number | null {
  const thrown = throws(call) as Error & { statusCode?: number };

  return thrown instanceof ForbiddenError && thrown.message === new ForbiddenError().message ? 403 : null;
}

/* A deal marked won by the signed-in person, with the id of the invoice it drafted. */
function wonWithInvoice(dealId: string): string {
  const invoice = invoiceOfDeal(crmDeals.winDeal(dealId));

  if (invoice === null) {
    throw new Error("the won deal made no invoice");
  }

  return invoice.id;
}

/* What a timeline's log form sends: a row with the id the browser made and the day and time the form shows. */
function typed(fields: Partial<TimelineEntry>): TimelineEntry {
  const now = localStamp(new Date());

  return {
    id: uuidv7(),
    kind: ActivityKind.Call,
    occurredOn: stampDay(now),
    occurredTime: stampTime(now),
    subject: "Called the buyer",
    body: null,
    durationMinutes: null,
    outcomeId: null,
    subjects: [],
    ...fields,
  } as TimelineEntry;
}

/* How many activities a record's timeline has. */
function loggedOn(subject: { kind: string; id: string }): number {
  return crmActivities.listActivitiesPage({ subject }, 1, 10).total;
}

const EVERYONE: Parameters<typeof crmDeals.exportDeals>[0] = { status: "", stage: "", owner: "", close: "", q: "", sort: "created", dir: "desc" };

/* Two reps, a manager and the owner, a company and a deal for each rep. */
function setUp() {
  const imogen = person(["sales"]);
  const kwame = person(["sales"]);
  const manager = person(["sales", "manager"]);
  const owner = person(["sales", "manager", "admin"]);
  const hers = company("Records Test Company Hers", imogen);
  const his = company("Records Test Company His", kwame);
  const nobodys = company("Records Test Company Nobody", null);

  return {
    imogen,
    kwame,
    manager,
    owner,
    hers,
    his,
    nobodys,
    herDeal: deal("Records test deal hers", imogen, hers),
    hisDeal: deal("Records test deal his", kwame, his),
    freeDeal: deal("Records test deal nobody", null, nobodys),
  };
}

test("what a rep, a manager and the owner may do to a record", () => {
  test("a rep reads every deal, changes only the deals they own, and exports nothing", () => {
    const made = setUp();

    session.login(made.imogen);

    // Reading: the table of everyone's deals and another rep's deal.
    const everyone = dealsLoad(request("?q=Records+test+deal"), RESPONSE).deals.map((each: Deal) => each.name);
    const his = dealsLoad(request(`?owner=${made.kwame}`), RESPONSE).deals.map((each: Deal) => each.name);

    equal(everyone.sort(), ["Records test deal hers", "Records test deal his", "Records test deal nobody"]);
    equal(his, ["Records test deal his"]);

    // Changing her own.
    equal(crmDeals.updateDeal(made.herDeal.id, { name: "Renamed by its owner" }).name, "Renamed by its owner");

    // Changing another rep's deal, each way the browser can.
    const stages = crmDeals.listStages().filter((stage) => stage.archivedAt === null);
    const next = stages.find((stage) => stage.id !== made.hisDeal.stageId)!;
    const reason = crmDeals.listLossReasons()[0];

    equal(statusOf(() => crmDeals.updateDeal(made.hisDeal.id, { name: "Taken" })), 403);
    equal(statusOf(() => crmDeals.updateDeal(made.hisDeal.id, { ownerUserId: made.imogen })), 403);
    equal(statusOf(() => crmDeals.moveDeal(made.hisDeal.id, next.id)), 403);
    equal(statusOf(() => crmDeals.winDeal(made.hisDeal.id)), 403);
    equal(statusOf(() => crmDeals.loseDeal(made.hisDeal.id, reason.id)), 403);

    // Giving her own deal to another rep.
    equal(statusOf(() => crmDeals.updateDeal(made.herDeal.id, { ownerUserId: made.kwame })), 403);

    // Adding a deal for another rep.
    equal(statusOf(() => crmDeals.createDeal({ name: "For Kwame", ownerUserId: made.kwame })), 403);

    // The export of everyone's deals, of another rep's and of her own.
    equal(statusOf(() => crmDeals.exportDeals(EVERYONE)), 403);
    equal(statusOf(() => crmDeals.exportDeals({ ...EVERYONE, owner: made.kwame })), 403);
    equal(statusOf(() => crmDeals.exportDeals({ ...EVERYONE, owner: made.imogen })), 403);

    const stored = crmDeals.findDeal(made.hisDeal.id);

    equal([stored.name, stored.ownerUserId, stored.stageId, stored.status], [
      "Records test deal his",
      made.kwame,
      made.hisDeal.stageId,
      "open",
    ]);
    equal(crmDeals.findDeal(made.herDeal.id).ownerUserId, made.imogen);
  });

  test("a rep takes a deal nobody owns, as the board offers", () => {
    const made = setUp();

    session.login(made.imogen);

    equal(crmDeals.updateDeal(made.freeDeal.id, { ownerUserId: made.imogen }).ownerUserId, made.imogen);
  });

  test("a manager and the owner change any deal and export everyone's", () => {
    const made = setUp();

    for (const who of [made.manager, made.owner]) {
      session.login(who);

      equal(crmDeals.updateDeal(made.hisDeal.id, { name: `Renamed by ${who}` }).name, `Renamed by ${who}`);
      equal(crmDeals.updateDeal(made.herDeal.id, { ownerUserId: made.kwame }).ownerUserId, made.kwame);
      equal(crmDeals.updateDeal(made.herDeal.id, { ownerUserId: made.imogen }).ownerUserId, made.imogen);
      equal(crmDeals.exportDeals(EVERYONE).includes("Records test deal hers"), true);
    }
  });

  test("a rep is refused on a task of another rep's deal, through the rpc and through the live list", () => {
    const made = setUp();
    const theirs = taskOn(made.hisDeal.id, made.his, made.kwame, "Call the buyer");
    const unassigned = taskOn(made.hisDeal.id, made.his, null, "Send the quote");

    session.login(made.imogen);

    // She reads the list of his deal, with no line to add a task.
    const list = workTasks.loadTaskList({ kind: DEAL, id: made.hisDeal.id }, made.his);

    equal(list.canManage, false);
    equal(list.tasks.map((task: ListedTask) => task.title).sort(), ["Call the buyer", "Send the quote"]);

    const row = list.tasks.get(theirs.id) as ListedTask;

    // The rpc functions.
    equal(statusOf(() => workTasks.setTaskStatus(theirs.id, TaskStatus.Done)), 403);
    equal(statusOf(() => workTasks.setTaskStatus(unassigned.id, TaskStatus.Done)), 403);
    equal(statusOf(() => workTasks.saveTask({ id: theirs.id, clientId: made.his, title: "Taken" })), 403);
    equal(
      statusOf(() => workTasks.saveTask({ id: theirs.id, clientId: made.his, title: "Mine", assigneeUserId: made.imogen })),
      403,
    );

    // A new task on his deal, with no assignee and assigned to herself.
    const added = { clientId: made.his, subject: { kind: DEAL, id: made.hisDeal.id }, title: "Added" };

    equal(statusOf(() => workTasks.saveTask(added)), 403);
    equal(statusOf(() => workTasks.saveTask({ ...added, assigneeUserId: made.imogen })), 403);

    // His task moved to her own deal.
    equal(
      statusOf(() => {
        return workTasks.saveTask({
          id: theirs.id,
          clientId: made.hers,
          subject: { kind: DEAL, id: made.herDeal.id },
          title: "Moved",
        });
      }),
      403,
    );

    // The live list of his deal.
    const fresh = {
      id: uuidv7(),
      title: "Added",
      status: TaskStatus.Todo,
      assigneeUserId: null,
      dueOn: null,
      billable: false,
    };

    equal(statusOf(() => list.tasks.update({ ...row, status: TaskStatus.Done })), 403);
    equal(statusOf(() => list.tasks.update({ ...row, title: "Taken" })), 403);
    equal(statusOf(() => list.tasks.insert(fresh)), 403);
    equal(statusOf(() => list.tasks.insert({ ...fresh, id: uuidv7(), assigneeUserId: made.imogen })), 403);

    const stored = workTasks.findTask(theirs.id);

    equal([stored.title, stored.status, stored.assigneeUserId, stored.clientId], [
      "Call the buyer",
      TaskStatus.Todo,
      made.kwame,
      made.his,
    ]);
    equal(workTasks.listTasks({ subject: { kind: DEAL, id: made.hisDeal.id } }).length, 2);
  });

  test("a rep completes a task assigned to them on another rep's deal, and changes the tasks of their own deal", () => {
    const made = setUp();
    const assigned = taskOn(made.hisDeal.id, made.his, made.imogen, "Help with the survey");
    const own = taskOn(made.herDeal.id, made.hers, made.kwame, "On her deal, assigned to him");

    session.login(made.imogen);

    equal(workTasks.setTaskStatus(assigned.id, TaskStatus.Done).status, TaskStatus.Done);
    equal(workTasks.setTaskStatus(own.id, TaskStatus.Doing).status, TaskStatus.Doing);
    equal(workTasks.loadTaskList({ kind: DEAL, id: made.herDeal.id }, made.hers).canManage, true);

    const added = workTasks.saveTask({
      clientId: made.hers,
      subject: { kind: DEAL, id: made.herDeal.id },
      title: "Added to her own deal",
    });

    equal(added.title, "Added to her own deal");

    // The deal's owner changes the task on his deal, and a manager any task.
    session.login(made.kwame);
    equal(workTasks.setTaskStatus(assigned.id, TaskStatus.Todo).status, TaskStatus.Todo);
    equal(statusOf(() => workTasks.setTaskStatus(added.id, TaskStatus.Done)), 403);

    session.login(made.manager);
    equal(workTasks.setTaskStatus(added.id, TaskStatus.Done).status, TaskStatus.Done);
  });

  test("a rep completes a task assigned to them on another rep's deal, and their rename, reassignment and move are refused", () => {
    const made = setUp();
    const assigned = taskOn(made.hisDeal.id, made.his, made.imogen, "Help with the survey");
    const second = taskOn(made.hisDeal.id, made.his, made.imogen, "Measure the dock");

    /* What is stored of a task. */
    const storedOf = (id: string): (string | null)[] => {
      const stored = workTasks.findTask(id);

      return [stored.title, stored.assigneeUserId, stored.dueOn, stored.clientId, stored.subjectKind, stored.subjectId];
    };

    const before = storedOf(assigned.id);

    session.login(made.imogen);

    // The rpc functions: the status alone goes through.
    equal(workTasks.setTaskStatus(assigned.id, TaskStatus.Done).status, TaskStatus.Done);
    equal(workTasks.saveTask({ id: assigned.id, clientId: made.his, title: "Help with the survey", status: TaskStatus.Todo }).status, TaskStatus.Todo);

    // Her rename, her reassignment, a new due day, and her rename with the status.
    const kept = { id: assigned.id, clientId: made.his, title: "Help with the survey" };

    equal(statusOf(() => workTasks.saveTask({ ...kept, title: "Renamed by its assignee" })), 403);
    equal(statusOf(() => workTasks.saveTask({ ...kept, assigneeUserId: made.kwame })), 403);
    equal(statusOf(() => workTasks.saveTask({ ...kept, assigneeUserId: null })), 403);
    equal(statusOf(() => workTasks.saveTask({ ...kept, dueOn: "2031-01-15" })), 403);
    equal(statusOf(() => workTasks.saveTask({ ...kept, title: "Renamed", status: TaskStatus.Done })), 403);

    // Her move of the task to her own deal, and to her own company.
    equal(statusOf(() => workTasks.saveTask({ ...kept, clientId: made.hers, subject: { kind: DEAL, id: made.herDeal.id } })), 403);
    equal(statusOf(() => workTasks.saveTask({ ...kept, clientId: made.hers, subject: null })), 403);

    // A task she adds to his deal, assigned to herself.
    equal(
      statusOf(() => {
        return workTasks.saveTask({
          clientId: made.his,
          subject: { kind: DEAL, id: made.hisDeal.id },
          title: "Added",
          assigneeUserId: made.imogen,
        });
      }),
      403,
    );

    equal(storedOf(assigned.id), before);
    equal(workTasks.findTask(assigned.id).status, TaskStatus.Todo);

    // The live list of his deal: no line to add a task, and the same answers.
    const list = workTasks.loadTaskList({ kind: DEAL, id: made.hisDeal.id }, made.his);
    const row = list.tasks.get(second.id) as ListedTask;
    const secondBefore = storedOf(second.id);

    equal(list.canManage, false);
    equal(statusOf(() => list.tasks.update({ ...row, title: "Renamed by its assignee" })), 403);
    equal(statusOf(() => list.tasks.update({ ...row, assigneeUserId: made.kwame })), 403);
    equal(statusOf(() => list.tasks.update({ ...row, dueOn: "2031-01-15" })), 403);
    equal(statusOf(() => list.tasks.update({ ...row, title: "Renamed", status: TaskStatus.Done })), 403);
    equal(storedOf(second.id), secondBefore);
    equal(workTasks.findTask(second.id).status, TaskStatus.Todo);

    list.tasks.update({ ...row, status: TaskStatus.Done });

    equal(workTasks.findTask(second.id).status, TaskStatus.Done);
    equal(storedOf(second.id), secondBefore);
    equal(workTasks.listTasks({ subject: { kind: DEAL, id: made.hisDeal.id } }).length, 2);

    // The deal's owner changes the same task in any way.
    session.login(made.kwame);
    equal(workTasks.saveTask({ ...kept, title: "Renamed by the deal's owner" }).title, "Renamed by the deal's owner");
  });

  test("a rep adds a company they own, and none owned by another rep or by nobody", () => {
    const made = setUp();
    const named = (name: string): number => workClients.searchClients(name).length;

    session.login(made.imogen);

    equal(statusOf(() => workClients.saveClient({ name: "Records Test Added For Kwame", ownerUserId: made.kwame })), 403);
    equal(statusOf(() => workClients.saveClient({ name: "Records Test Added For Nobody", ownerUserId: null })), 403);
    equal(statusOf(() => workClients.saveClient({ name: "Records Test Added For Nobody" })), 403);
    equal(named("Records Test Added For"), 0);

    const added = workClients.saveClient({ name: "Records Test Added For Herself", ownerUserId: made.imogen });

    equal(added.ownerUserId, made.imogen);
    equal(named("Records Test Added For"), 1);

    // The list still offers her its Add button.
    equal(clientsLoad(request(), RESPONSE).canManage, true);

    // A manager and the owner add a company for anyone and for nobody.
    for (const who of [made.manager, made.owner]) {
      session.login(who);

      equal(workClients.saveClient({ name: `Records Test By ${who} For Kwame`, ownerUserId: made.kwame }).ownerUserId, made.kwame);
      equal(workClients.saveClient({ name: `Records Test By ${who} For Nobody` }).ownerUserId, null);
    }
  });

  test("a rep's Add company form opens with the rep as owner, and saved as it opens it adds a company the rep owns", () => {
    const made = setUp();

    session.login(made.imogen);

    const data = clientsLoad(request(), RESPONSE, { ...COMPANY_PAGES, defaultOwner: "me" });

    // The page's data: she is one of the owners offered, and the form opens with her.
    equal(data.canManage, true);
    equal(data.owners.some((owner) => owner.id === made.imogen), true);
    equal(data.newClientOwner, made.imogen);

    // What the form sends as it opens, with the name a person types.
    const added = workClients.saveClient({
      name: "Records Test Added From The Form",
      billingEmail: "",
      addressLine1: "",
      addressLine2: "",
      city: "",
      region: "",
      postalCode: "",
      country: "",
      ownerUserId: data.newClientOwner || null,
      note: "",
    });

    equal(added.ownerUserId, made.imogen);
    equal(workClients.findClient(added.id).ownerUserId, made.imogen);

    // A manager's form opens with the manager, who is one of the owners too.
    session.login(made.manager);
    equal(clientsLoad(request(), RESPONSE, COMPANY_PAGES).newClientOwner, made.manager);
  });

  test("an id no deal has is refused to a rep as another rep's deal is, and the deal's page is not found for a rep and a manager", () => {
    const made = setUp();
    const missing = uuidv7();
    const stage = crmDeals.listStages().filter((each) => each.archivedAt === null)[0];
    const page = { ...request(), params: { id: missing } } as unknown as Request;

    session.login(made.imogen);

    equal(statusOf(() => crmDeals.updateDeal(missing, { name: "Nothing" })), 403);
    equal(statusOf(() => crmDeals.moveDeal(missing, stage.id)), 403);
    equal(statusOf(() => crmDeals.winDeal(missing)), 403);
    equal(statusOf(() => crmDeals.updateDeal(made.hisDeal.id, { name: "Taken" })), 403);
    equal(statusOf(() => dealRoute(page, RESPONSE)), 404);

    session.login(made.manager);

    equal(statusOf(() => crmDeals.updateDeal(missing, { name: "Nothing" })), 404);
    equal(statusOf(() => dealRoute(page, RESPONSE)), 404);
  });

  test("a task about a company is its owner's, and a task about a company nobody owns is a manager's", () => {
    const made = setUp();
    const subject = { kind: COMPANY, id: made.his };
    const theirs = workTasks.recordTask({ clientId: made.his, subject, title: "Renew the contract", billable: false });
    const free = workTasks.recordTask({ clientId: made.nobodys, title: "Find an owner", billable: false });

    session.login(made.imogen);

    equal(statusOf(() => workTasks.setTaskStatus(theirs.id, TaskStatus.Done)), 403);
    equal(statusOf(() => workTasks.setTaskStatus(free.id, TaskStatus.Done)), 403);
    equal(statusOf(() => workTasks.saveTask({ clientId: made.his, title: "Added" })), 403);
    equal(workTasks.loadTaskList(subject, made.his).canManage, false);

    session.login(made.kwame);
    equal(workTasks.setTaskStatus(theirs.id, TaskStatus.Done).status, TaskStatus.Done);

    session.login(made.manager);
    equal(workTasks.setTaskStatus(free.id, TaskStatus.Done).status, TaskStatus.Done);
  });

  test("a rep reads every company, changes only the companies they own, and gives one to nobody else", () => {
    const made = setUp();

    session.login(made.imogen);

    // Reading: the pickers of the deal and task forms search every company.
    equal(workClients.searchClients("Records Test Company").length, 3);
    equal(workClients.findClient(made.his).name, "Records Test Company His");

    // Her own company and its people.
    equal(workClients.saveClient({ id: made.hers, name: "Records Test Company Hers Renamed" }).name, "Records Test Company Hers Renamed");
    equal(workClients.saveContact({ clientId: made.hers, name: "Her Contact" }).name, "Her Contact");

    // Another rep's company, a company nobody owns, and their people.
    const contact = db.query<{ id: string }>`
      insert into workClients.contacts (
        clientId,
        name,
        isPrimary
      ) values (
        ${made.his},
        'His Contact',
        true
      )
      returning id
    `.firstOrThrow().id;

    equal(statusOf(() => workClients.saveClient({ id: made.his, name: "Taken" })), 403);
    equal(statusOf(() => workClients.saveClient({ id: made.nobodys, name: "Taken" })), 403);
    equal(statusOf(() => workClients.setOwner(made.his, made.imogen)), 403);
    equal(statusOf(() => workClients.setOwner(made.nobodys, made.imogen)), 403);
    equal(statusOf(() => workClients.archiveClient(made.his)), 403);
    equal(statusOf(() => workClients.setLifecycle(made.his, "former" as never)), 403);
    equal(statusOf(() => workClients.saveContact({ clientId: made.his, name: "Planted" })), 403);
    equal(statusOf(() => workClients.saveContact({ id: contact, clientId: made.his, name: "Renamed" })), 403);
    equal(statusOf(() => workClients.deleteContact(contact)), 403);

    // Her own company given to another rep, or to nobody.
    equal(statusOf(() => workClients.setOwner(made.hers, made.kwame)), 403);
    equal(statusOf(() => workClients.saveClient({ id: made.hers, name: "Hers", ownerUserId: made.kwame })), 403);
    equal(statusOf(() => workClients.setOwner(made.hers, null)), 403);

    // The export and the import are a manager's.
    equal(statusOf(() => workClients.exportClients({ query: "", owner: "" })), 403);

    const stored = workClients.findClient(made.his);

    equal([stored.name, stored.ownerUserId, stored.status, stored.lifecycle], [
      "Records Test Company His",
      made.kwame,
      "active",
      "customer",
    ]);
    equal(workClients.findClient(made.hers).ownerUserId, made.imogen);
    equal(workClients.listContacts(made.his).map((each) => each.name), ["His Contact"]);
  });

  test("a manager changes any company and sets its owner", () => {
    const made = setUp();

    session.login(made.manager);

    equal(workClients.saveClient({ id: made.his, name: "Records Test Company His Renamed" }).ownerUserId, made.kwame);
    equal(workClients.setOwner(made.his, made.imogen).ownerUserId, made.imogen);
    equal(workClients.setOwner(made.nobodys, made.kwame).ownerUserId, made.kwame);
  });

  test("a rep logs what they did themselves, and Done by offers a rep only themselves", () => {
    const made = setUp();
    const subject = { kind: DEAL, id: made.hisDeal.id };

    session.login(made.imogen);

    const timeline = crmActivities.loadTimeline(subject);

    equal(timeline.doers.map((doer) => doer.id), [made.imogen]);

    const logged = crmActivities.logActivity({ kind: ActivityKind.Call, subject: "Called the buyer", subjects: [subject] });

    equal([logged.loggedByUserId, logged.doneByUserId], [made.imogen, made.imogen]);

    equal(
      statusOf(() => {
        return crmActivities.logActivity({
          kind: ActivityKind.Call,
          subject: "A call Kwame never made",
          doneByUserId: made.kwame,
          subjects: [subject],
        });
      }),
      403,
    );

    // Another rep neither changes nor deletes her entry.
    session.login(made.kwame);
    equal(statusOf(() => crmActivities.updateActivity(logged.id, { subject: "Rewritten" })), 403);
    equal(statusOf(() => crmActivities.deleteActivity(logged.id)), 403);

    // A manager logs for the team, and is offered the team.
    session.login(made.manager);

    const offered = crmActivities.loadTimeline(subject).doers.map((doer) => doer.id);

    equal(offered.includes(made.imogen) && offered.includes(made.kwame), true);
    equal(crmActivities.updateActivity(logged.id, { subject: "Corrected" }).subject, "Corrected");
  });

  test("a rep sees only their own sales numbers, and the team's page is a manager's", () => {
    const made = setUp();

    session.login(made.imogen);

    // What the routes pass: her own numbers.
    equal(metricsScope().ownerId, made.imogen);
    equal(forecastLoad(request(), RESPONSE, metricsScope()).title.length > 0, true);
    equal(overviewLoad(request(), RESPONSE, metricsScope()).title.length > 0, true);

    // Another rep's numbers and the team's, on each page of the package.
    for (const load of [forecastLoad, overviewLoad, teamLoad]) {
      equal(statusOf(() => load(request(), RESPONSE, { ownerId: made.kwame })), 403);
      equal(statusOf(() => load(request(), RESPONSE, {})), 403);
      equal(statusOf(() => load(request(), RESPONSE)), 403);
    }

    // Her own page asked for another owner in its address has no other owner's row.
    const asked = forecastLoad(request(`?owner=${made.kwame}`), RESPONSE, metricsScope());

    equal(JSON.stringify(asked).includes(made.kwame), false);

    // The team page's route.
    equal(statusOf(() => teamRoute(request(), RESPONSE)), 403);

    session.login(made.manager);

    equal(metricsScope().ownerId, undefined);
    equal(teamLoad(request(), RESPONSE, metricsScope()).title.length > 0, true);
    equal(forecastLoad(request(), RESPONSE, { ownerId: made.kwame }).title.length > 0, true);
  });

  test("a rep reopens their own won deal while its invoice is a draft, and the draft is deleted", () => {
    const made = setUp();

    session.login(made.imogen);

    const invoiceId = wonWithInvoice(made.herDeal.id);
    const reopened = crmDeals.reopenDeal(made.herDeal.id);

    equal(reopened.status, DealStatus.Open);
    equal(invoiceOfDeal(reopened), null);
    equal(throws(() => accountingInvoices.findInvoice(invoiceId)) instanceof Error, true);
  });

  test("a rep's reopen of their own won deal is refused once its invoice is sent or paid, and the deal, the invoice and the books stay", () => {
    const made = setUp();

    session.login(made.imogen);

    const invoiceId = wonWithInvoice(made.herDeal.id);

    // A manager sends the invoice, which posts it to the books.
    session.login(made.manager);
    accountingInvoices.sendInvoice(invoiceId);

    const receivable = ledger.ledgerBalance("1100", ALWAYS);
    const posted = ledger.findPosting("invoice", invoiceId)?.id;

    equal(posted !== undefined, true);

    // Sent and unpaid.
    session.login(made.imogen);
    equal(refusal(() => crmDeals.reopenDeal(made.herDeal.id)), 403);
    equal(crmDeals.findDeal(made.herDeal.id).status, DealStatus.Won);

    session.login(made.manager);
    equal(accountingInvoices.findInvoice(invoiceId).status, InvoiceStatus.Sent);
    equal(ledger.findPosting("invoice", invoiceId)?.id, posted);
    equal(ledger.ledgerBalance("1100", ALWAYS), receivable);

    // Partly paid, then paid.
    for (const amountCents of [100000, 400000]) {
      session.login(made.manager);
      accountingInvoices.addPayment({ invoiceId, amountCents, method: PaymentMethod.Check });

      session.login(made.imogen);
      equal(refusal(() => crmDeals.reopenDeal(made.herDeal.id)), 403);
      equal(crmDeals.findDeal(made.herDeal.id).status, DealStatus.Won);
    }

    session.login(made.manager);
    equal(accountingInvoices.findInvoice(invoiceId).status, InvoiceStatus.Sent);
    equal(accountingInvoices.findInvoice(invoiceId).balanceCents, 0);
    equal(ledger.findPosting("invoice", invoiceId)?.id, posted);
  });

  test("a manager and the owner reopen a rep's won deal with a sent invoice, which is made void and reversed once", () => {
    const made = setUp();

    for (const [who, dealId] of [[made.manager, made.herDeal.id], [made.owner, made.hisDeal.id]]) {
      session.login(who);

      const invoiceId = wonWithInvoice(dealId);
      const before = ledger.ledgerBalance("1100", ALWAYS);

      accountingInvoices.sendInvoice(invoiceId);

      equal(Math.abs(ledger.ledgerBalance("1100", ALWAYS) - before), 500000);
      equal(crmDeals.reopenDeal(dealId).status, DealStatus.Open);
      equal(accountingInvoices.findInvoice(invoiceId).status, InvoiceStatus.Void);
      equal(ledger.findPosting("invoice", invoiceId), undefined);
      equal(ledger.ledgerBalance("1100", ALWAYS), before);
    }
  });

  test("a rep's activity with a next step is refused on another rep's record and nothing is logged, and without one it is logged", () => {
    const made = setUp();
    const hisDeal = { kind: DEAL, id: made.hisDeal.id };
    const hisCompany = { kind: COMPANY, id: made.his };
    const herDeal = { kind: DEAL, id: made.herDeal.id };
    const followUp = { title: "Send the quote", dueOn: "2031-01-15" };

    session.login(made.imogen);

    // Another rep's deal and company: the next step refuses the activity with it.
    for (const subject of [hisDeal, hisCompany]) {
      const timeline = crmActivities.loadTimeline(subject);

      equal(refusal(() => timeline.entries.insert(typed({ followUp }))), 403);
      equal(loggedOn(subject), 0);
      equal(workTasks.listTasks({ subject }).length, 0);
    }

    equal(workTasks.listTasks({ assigneeUserId: made.imogen }).length, 0);

    // The same activity with no next step.
    crmActivities.loadTimeline(hisDeal).entries.insert(typed({}));

    equal(loggedOn(hisDeal), 1);
    equal(workTasks.listTasks({ subject: hisDeal }).length, 0);

    // Her own deal: the next step is a task about the deal, assigned to her.
    crmActivities.loadTimeline(herDeal).entries.insert(typed({ followUp }));

    const hers = workTasks.listTasks({ subject: herDeal });

    equal(loggedOn(herDeal), 1);
    equal(hers.map((task) => [task.title, task.assigneeUserId, task.clientId]), [["Send the quote", made.imogen, made.hers]]);

    // A manager adds a next step on any record.
    session.login(made.manager);
    crmActivities.loadTimeline(hisDeal).entries.insert(typed({ followUp }));

    equal(loggedOn(hisDeal), 2);
    equal(workTasks.listTasks({ subject: hisDeal }).map((task) => task.assigneeUserId), [made.manager]);
  });

  test("a rep's task about another rep's record is refused when it is filed under the rep's own company", () => {
    const made = setUp();
    const hisCompany = { kind: COMPANY, id: made.his };
    const hisDeal = { kind: DEAL, id: made.hisDeal.id };
    const herCompany = { kind: COMPANY, id: made.hers };
    const herDeal = { kind: DEAL, id: made.herDeal.id };

    const hisPerson = {
      kind: PERSON,
      id: db.query<{ id: string }>`
        insert into workClients.contacts (
          clientId,
          name,
          isPrimary
        ) values (
          ${made.his},
          'His Contact',
          true
        )
        returning id
      `.firstOrThrow().id,
    };

    /* How many tasks are filed under her company and under his. */
    const written = (): number => {
      return workTasks.listTasks({ clientId: made.hers }).length
        + workTasks.listTasks({ clientId: made.his }).length;
    };

    session.login(made.imogen);

    // His company, his deal and his person, each named with her own company.
    for (const subject of [hisCompany, hisDeal, hisPerson]) {
      equal(statusOf(() => workTasks.saveTask({ title: "x", clientId: made.hers, subject })), 403);
      equal(statusOf(() => workTasks.saveTask({ title: "x", clientId: made.hers, subject, assigneeUserId: made.imogen })), 403);
      equal(workTasks.loadTaskList(subject, made.hers).canManage, false);

      equal(
        statusOf(() => {
          return workTasks.loadTaskList(subject, made.hers).tasks.insert({
            id: uuidv7(),
            title: "x",
            status: TaskStatus.Todo,
            assigneeUserId: null,
            dueOn: null,
            billable: false,
          });
        }),
        403,
      );
    }

    // Her own deal and her own company, filed under his company.
    equal(statusOf(() => workTasks.saveTask({ title: "x", clientId: made.his, subject: herDeal })), 403);
    equal(statusOf(() => workTasks.saveTask({ title: "x", clientId: made.his, subject: herCompany })), 403);

    // Her own task moved to his company's record.
    const own = taskOn(made.herDeal.id, made.hers, made.imogen, "Her own task");

    equal(statusOf(() => workTasks.saveTask({ id: own.id, title: "x", clientId: made.hers, subject: hisCompany })), 403);
    equal(written(), 1);
    equal(workTasks.findTask(own.id).subjectId, made.herDeal.id);

    // The same calls about her own records.
    equal(workTasks.saveTask({ title: "On her company", clientId: made.hers, subject: herCompany }).subjectId, made.hers);
    equal(workTasks.saveTask({ title: "On her deal", clientId: made.hers, subject: herDeal }).subjectId, made.herDeal.id);
    equal(workTasks.saveTask({ title: "Under her company", clientId: made.hers }).clientId, made.hers);
    equal(workTasks.loadTaskList(herCompany, made.hers).canManage, true);
    equal(written(), 4);
  });
});
