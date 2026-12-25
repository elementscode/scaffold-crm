import { equal, getAppUrl, test } from "@elements/app";
import * as crmDeals from "@elements/crm-deals";
import * as email from "@elements/email";
import { MessageKind, SendOutcome } from "@elements/email/models";
import * as workTasks from "@elements/work-tasks";
import { TaskStatus } from "@elements/work-tasks/models";
import { sendWeeklyEmail, weeklyEmail, weeklyKey } from "#app/jobs/weekly-email";
import type { TeamMember } from "#app/shared/people";
import { managerSubject, managerWeekOf, repSubject, weekOf } from "./week";
import { noon, testCall, testCompany, testDeal, testPerson, testStage, testTask, testWon } from "./week-fixtures";

/* The Monday every test counts on. Its week is Mar 9 to Mar 15, 2020, the
   week before is Mar 2 to Mar 8, and its quarter is Q1 2020. */
const MONDAY = "2020-03-09";

/* A rep's deals and tasks around that Monday. */
function repRows(rep: TeamMember, teammate: TeamMember): void {
  const stageId = testStage();
  const companyId = testCompany();
  const mine = { ownerId: rep.id, stageId };

  testDeal({ ...mine, name: "Harbor rollout", amountCents: 1200000, createdOn: "2020-03-02", expectedCloseOn: "2020-03-13" });
  testDeal({ ...mine, name: "Sunday signature", amountCents: 80050, createdOn: "2020-03-02", expectedCloseOn: "2020-03-15" });
  testDeal({ ...mine, name: "Next week renewal", amountCents: 400000, createdOn: "2020-03-02", expectedCloseOn: "2020-03-16" });
  testDeal({ ...mine, name: "Stalled pilot", amountCents: 600000, createdOn: "2020-02-01", expectedCloseOn: "2020-04-20" });
  testDeal({ ...mine, name: "Two weeks silent", amountCents: 250000, createdOn: "2020-02-24" });

  const called = testDeal({ ...mine, name: "Old but called", amountCents: 300000, createdOn: "2020-02-01" });

  testCall(called.id, rep.id, "2020-03-05");

  testDeal({
    ownerId: teammate.id,
    stageId,
    name: "Teammate deal",
    amountCents: 900000,
    createdOn: "2020-02-01",
    expectedCloseOn: "2020-03-10",
  });

  testTask(companyId, rep.id, "Book the review", "2020-03-12");
  testTask(companyId, rep.id, "Send the contract", "2020-03-02");
  testTask(companyId, rep.id, "Plan next quarter", "2020-03-16");
  testTask(companyId, teammate.id, "Teammate task", "2020-03-10");

  const done = testTask(companyId, rep.id, "Already done", "2020-03-10");

  workTasks.recordTask({ id: done.id, clientId: companyId, title: done.title, status: TaskStatus.Done });
}

test("the weekly email", () => {
  test("a rep's week is their deals closing Monday to Sunday, their quiet deals and their tasks due", () => {
    const rep = testPerson("Rhea Lindqvist");
    const teammate = testPerson("Tobias Okafor");

    repRows(rep, teammate);

    const week = weekOf(rep.id, MONDAY);

    equal(week.weekStartsOn, "2020-03-09");
    equal(week.weekEndsOn, "2020-03-15");

    equal(week.closing.map((deal) => [deal.name, deal.amount, deal.close]), [
      ["Harbor rollout", "$12,000", "Mar 13, 2020"],
      ["Sunday signature", "$800.50", "Mar 15, 2020"],
    ]);

    equal(week.quiet.map((deal) => [deal.name, deal.idle]), [
      ["Stalled pilot", "No activity in 37 days"],
      ["Two weeks silent", "No activity in 14 days"],
    ]);

    equal(week.tasks.map((task) => [task.title, task.due, task.late]), [
      ["Send the contract", "Mar 2, 2020", true],
      ["Book the review", "Mar 12, 2020", false],
    ]);

    equal(repSubject(week), "Your week: 2 deals closing, 2 deals gone quiet, 2 tasks due");
  });

  test("a rep's email lists each deal and task with a link into the app", () => {
    const rep = testPerson("Rhea Lindqvist");
    const teammate = testPerson("Tobias Okafor");

    repRows(rep, teammate);

    const message = weeklyEmail(rep, MONDAY);
    const html = message.body.toHtml();
    const harbor = crmDeals.listDeals({ ownerUserId: rep.id, search: "Harbor rollout" })[0];

    equal(message.subject, "Your week: 2 deals closing, 2 deals gone quiet, 2 tasks due");
    equal(message.body.toText().includes("Rhea Lindqvist, this is your week, Mar 9 to Mar 15."), true);
    equal(html.includes(`href='${getAppUrl()}/b/deals/${harbor.id}'`), true);
    equal(html.includes("$12,000"), true);
    equal(html.includes("No activity in 37 days"), true);
    equal(html.includes("Was due Mar 2, 2020"), true);
    equal(html.includes("Due Mar 12, 2020"), true);
    equal(html.includes("Teammate deal"), false);
    equal(html.includes("Next week renewal"), false);
    equal(html.includes("Plan next quarter"), false);
    equal(html.includes(message.unsubscribeUrl), true);
    equal(message.unsubscribeUrl.startsWith(`${getAppUrl()}/email/unsubscribe/`), true);
  });

  test("a rep with an empty week is sent one line that says so", () => {
    const rep = testPerson("Nadia Brennan");
    const message = weeklyEmail(rep, MONDAY);
    const html = message.body.toHtml();

    equal(message.subject, "Your week: nothing due");
    equal(html.includes("Nothing is closing this week, no deal has gone quiet and no task is due."), true);
    equal(html.includes("Deals Closing This Week"), false);
  });

  test("a manager's week is what the team won last week and the quarter's forecast", () => {
    const manager = testPerson("Mirela Soto", true);
    const rep = testPerson("Rhea Lindqvist");
    const teammate = testPerson("Tobias Okafor");
    const stageId = testStage();
    const before = managerWeekOf(MONDAY);

    const fleet = testWon(
      { ownerId: rep.id, stageId, name: "Fleet contract", amountCents: 3000000, createdOn: "2020-02-03" },
      "2020-03-04",
    );

    const clinic = testWon(
      { ownerId: teammate.id, stageId, name: "Clinic expansion", amountCents: 1000000, createdOn: "2020-02-03" },
      "2020-03-08",
    );

    testWon({ ownerId: rep.id, stageId, name: "Monday win", amountCents: 700000, createdOn: "2020-02-03" }, "2020-03-09");
    testWon({ ownerId: rep.id, stageId, name: "February win", amountCents: 500000, createdOn: "2020-01-06" }, "2020-02-10");

    const lost = testDeal({ ownerId: rep.id, stageId, name: "Lost bid", amountCents: 900000, createdOn: "2020-02-03" });
    const reason = crmDeals.recordLossReason(`Price ${Date.now()}`);

    crmDeals.recordLost(lost.id, reason.id, null, { userId: rep.id, at: noon("2020-03-05") });

    // The manager owns a deal too, and still gets the manager's email.
    testDeal({
      ownerId: manager.id,
      stageId,
      name: "Harbor rollout",
      amountCents: 1200000,
      createdOn: "2020-03-02",
      expectedCloseOn: "2020-03-13",
    });

    testDeal({
      ownerId: rep.id,
      stageId,
      name: "Stalled pilot",
      amountCents: 600000,
      createdOn: "2020-02-01",
      expectedCloseOn: "2020-04-20",
    });

    const week = managerWeekOf(MONDAY);
    const ours = week.won.filter((deal) => deal.id === fleet.id || deal.id === clinic.id);

    equal(week.lastWeekStartsOn, "2020-03-02");
    equal(week.lastWeekEndsOn, "2020-03-08");

    equal(ours.map((deal) => [deal.name, deal.owner, deal.amount, deal.closed]), [
      ["Fleet contract", "Rhea Lindqvist", "$30,000", "Mar 4, 2020"],
      ["Clinic expansion", "Tobias Okafor", "$10,000", "Mar 8, 2020"],
    ]);

    // Won last week: Fleet contract and Clinic expansion. The win on this
    // Monday, the win in February and the lost deal are not in it.
    equal(week.won.length - before.won.length, 2);
    equal(week.wonCents - before.wonCents, 4000000);

    // The quarter so far: the four wins. Weighted open: Harbor rollout at
    // half its amount. Stalled pilot closes next quarter.
    equal(week.quarter.quarter, "Q1 2020");
    equal(week.quarter.wonCents - before.quarter.wonCents, 5200000);
    equal(week.quarter.weightedCents - before.quarter.weightedCents, 600000);
    equal(week.quarter.forecastCents - before.quarter.forecastCents, 5800000);
    equal(week.quarter.forecastCents, week.quarter.wonCents + week.quarter.weightedCents);

    const message = weeklyEmail(manager, MONDAY);
    const html = message.body.toHtml();

    equal(message.subject, managerSubject(week));
    equal(message.subject.startsWith(`Last week: ${week.wonTotal} won. Q1 2020 forecast: `), true);
    const text = message.body.toText();

    equal(html.includes(`href='${getAppUrl()}/b/deals/${fleet.id}'`), true);
    equal(text.includes("Rhea Lindqvist, won Mar 4, 2020"), true);
    equal(text.includes("Tobias Okafor, won Mar 8, 2020"), true);
    equal(html.includes(week.quarter.forecast), true);
    equal(html.includes("Monday win"), false);
    equal(html.includes("Harbor rollout"), false);
  });

  test("sending twice for the same person and week records one message", () => {
    const rep = testPerson("Rhea Lindqvist");
    const first = sendWeeklyEmail(rep.id, MONDAY);
    const second = sendWeeklyEmail(rep.id, MONDAY);
    const recorded = email.findMessageByKey(weeklyKey(MONDAY, rep.id));

    equal(first?.outcome, SendOutcome.Sent);
    equal(second?.outcome, SendOutcome.Duplicate);
    equal(second?.message.id, first?.message.id);
    equal(recorded?.id, first?.message.id);
    equal(recorded?.address, rep.email);
    equal(recorded?.kind, MessageKind.Marketing);
    equal(recorded?.topic, "weekly");
    equal(recorded?.subject, "Your week: nothing due");
    equal(email.listMessages({ address: rep.email }).total, 1);
  });

  test("a person who unsubscribed from the weekly email is sent none", () => {
    const rep = testPerson("Rhea Lindqvist");

    email.unsubscribe({ address: rep.email, topic: "weekly" });

    equal(sendWeeklyEmail(rep.id, MONDAY)?.outcome, SendOutcome.Unsubscribed);
  });

  test("a person who left the sales team is sent nothing", () => {
    equal(sendWeeklyEmail("00000000-0000-4000-8000-000000000000", MONDAY), null);
  });
});
