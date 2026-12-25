import { db, uuidv7 } from "@elements/app";
import * as auth from "@elements/auth";
import * as crmActivities from "@elements/crm-activities";
import { ActivityKind } from "@elements/crm-activities/models";
import * as crmDeals from "@elements/crm-deals";
import type { Deal } from "@elements/crm-deals/models";
import * as workTasks from "@elements/work-tasks";
import type { Task } from "@elements/work-tasks/models";
import { team } from "#app/shared/people";
import type { TeamMember } from "#app/shared/people";

/*
 * Rows for the tests of the week and of the Today page. Each helper writes
 * through a package's own record function, as a seed does, so a test reads
 * back what the packages stored. The tests run in a year the demo data has
 * no deal in, and count only the rows of the people they add here.
 */

/* A text no other call gets, in this test file or in one that runs beside
   it, for a name that must be unique: the text and a new id. */
function unique(text: string): string {
  return `${text} ${uuidv7()}`;
}

/** Noon of a day on the server's clock, the instant a test backdates a write to. */
export function noon(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);

  return new Date(year, month - 1, date, 12);
}

/** Adds a person to the sales team: a rep, or a manager. */
export function testPerson(name: string, manager: boolean = false): TeamMember {
  const user = auth.createUser({
    email: `${unique("person").replace(/\s/g, "-")}@example.com`,
    name,
    roles: manager ? ["sales", "manager"] : ["sales"],
  });

  const member = team().find((each) => each.id === user.id);

  if (!member) {
    throw new Error("The new user is not on the sales team.");
  }

  return member;
}

/** A stage of a pipeline of the test's own, where a deal has an even chance to win. */
export function testStage(): string {
  const pipeline = crmDeals.recordPipeline(unique("Pipeline"));

  return crmDeals.recordStage({ pipelineId: pipeline.id, name: "Proposal", winProbability: 50 }).id;
}

/** A company, which a task is filed under. */
export function testCompany(): string {
  const row = db.query<{ id: string }>`
    insert into workClients.clients (
      name,
      defaultRateCents
    ) values (
      ${unique("Company")},
      ${0}
    )
    returning id
  `.firstOrThrow("insert returned no row");

  return row.id;
}

/** What a test says about a deal. */
export interface TestDeal {
  name: string;
  ownerId: string;
  stageId: string;
  amountCents: number;

  /** The day the deal was created. */
  createdOn: string;
  expectedCloseOn?: string;
}

/** An open deal, created on a day in the past. */
export function testDeal(input: TestDeal): Deal {
  return crmDeals.recordDeal(
    {
      name: input.name,
      amountCents: input.amountCents,
      stageId: input.stageId,
      ownerUserId: input.ownerId,
      expectedCloseOn: input.expectedCloseOn ?? null,
    },
    { userId: input.ownerId, at: noon(input.createdOn) },
  );
}

/** A deal won on a day. */
export function testWon(input: TestDeal, wonOn: string): Deal {
  const deal = testDeal(input);

  return crmDeals.recordWon(deal.id, { userId: input.ownerId, at: noon(wonOn) });
}

/** A call logged on a deal on a day. */
export function testCall(dealId: string, userId: string, day: string): void {
  crmActivities.recordActivity({
    kind: ActivityKind.Call,
    occurredAt: noon(day),
    loggedByUserId: userId,
    subject: "Call",
    subjects: [{ kind: "deal", id: dealId }],
  });
}

/** An open task of a person, due on a day. */
export function testTask(companyId: string, userId: string, title: string, dueOn: string): Task {
  return workTasks.recordTask({
    clientId: companyId,
    title,
    assigneeUserId: userId,
    dueOn,
    billable: false,
  });
}
