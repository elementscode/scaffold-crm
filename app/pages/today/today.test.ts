import { equal, test } from "@elements/app";
import * as workChat from "@elements/work-chat";
import { testCall, testCompany, testDeal, testPerson, testStage, testTask, testWon } from "#app/shared/sales/week-fixtures";
import { todayData } from "./today";

/* The day every test opens the page on, a Wednesday. Its month is March
   2020 and its quarter is Q1 2020. */
const DAY = "2020-03-11";

test("the Today page", () => {
  test("a rep sees their tasks due, their deals closing this month and their quiet deals", () => {
    const rep = testPerson("Rhea Lindqvist");
    const teammate = testPerson("Tobias Okafor");
    const stageId = testStage();
    const companyId = testCompany();
    const mine = { ownerId: rep.id, stageId };

    testDeal({ ...mine, name: "Harbor rollout", amountCents: 1200000, createdOn: "2020-03-02", expectedCloseOn: "2020-03-31" });
    testDeal({ ...mine, name: "First of the month", amountCents: 80050, createdOn: "2020-03-02", expectedCloseOn: "2020-03-01" });
    testDeal({ ...mine, name: "April renewal", amountCents: 400000, createdOn: "2020-03-02", expectedCloseOn: "2020-04-01" });
    testDeal({ ...mine, name: "Stalled pilot", amountCents: 600000, createdOn: "2020-02-01" });
    testDeal({ ...mine, name: "Two weeks silent", amountCents: 250000, createdOn: "2020-02-26" });

    const called = testDeal({ ...mine, name: "Old but called", amountCents: 300000, createdOn: "2020-02-01" });

    testCall(called.id, rep.id, "2020-03-05");

    testDeal({
      ownerId: teammate.id,
      stageId,
      name: "Teammate deal",
      amountCents: 900000,
      createdOn: "2020-02-01",
      expectedCloseOn: "2020-03-20",
    });

    testTask(companyId, rep.id, "Due today", "2020-03-11");
    testTask(companyId, rep.id, "Overdue", "2020-03-02");
    testTask(companyId, rep.id, "Due tomorrow", "2020-03-12");
    testTask(companyId, teammate.id, "Teammate task", "2020-03-11");

    const data = todayData(rep.id, DAY, false);

    equal(data.dayName, "Mar 11, 2020");
    equal(data.month, "March 2020");

    equal(data.tasks.map((task) => [task.title, task.late]), [
      ["Overdue", true],
      ["Due today", false],
    ]);

    equal(data.closing.map((deal) => [deal.name, deal.stage, deal.close, deal.amount]), [
      ["First of the month", "Proposal", "Mar 1, 2020", "$800.50"],
      ["Harbor rollout", "Proposal", "Mar 31, 2020", "$12,000"],
    ]);

    equal(data.quiet.map((deal) => [deal.name, deal.idle]), [
      ["Stalled pilot", "No activity in 39 days"],
      ["Two weeks silent", "No activity in 14 days"],
    ]);

    equal(data.quarter, null);
  });

  test("a rep with nothing due has empty lists", () => {
    const rep = testPerson("Nadia Brennan");
    const data = todayData(rep.id, DAY, false);

    equal(data.tasks, []);
    equal(data.closing, []);
    equal(data.quiet, []);
    equal(data.conversations, []);
    equal(data.unread, 0);
    equal(data.unreadMentions, 0);
    equal(data.unreadElsewhere, 0);
  });

  test("the conversations are the open deals with a message the person has not read", () => {
    const rep = testPerson("Rhea Lindqvist");
    const teammate = testPerson("Tobias Okafor");
    const stageId = testStage();
    const companyId = testCompany();

    const deal = testDeal({ ownerId: rep.id, stageId, name: "Harbor rollout", amountCents: 1200000, createdOn: "2020-03-02" });

    testDeal({ ownerId: rep.id, stageId, name: "Read deal", amountCents: 400000, createdOn: "2020-03-02" });

    workChat.follow({ kind: "deal", id: deal.id }, rep.id);
    workChat.recordMessage({ subject: { kind: "deal", id: deal.id }, userId: teammate.id, body: "They asked for the contract." });
    workChat.recordMessage({ subject: { kind: "deal", id: deal.id }, userId: teammate.id, body: "Can you send it today?" });

    workChat.follow({ kind: "company", id: companyId }, rep.id);
    workChat.recordMessage({ subject: { kind: "company", id: companyId }, userId: teammate.id, body: "New office." });

    const data = todayData(rep.id, DAY, false);

    equal(data.conversations.map((line) => [line.name, line.unread, line.href]), [
      ["Harbor rollout", 2, `/b/deals/${deal.id}`],
    ]);

    equal(data.unread, 3);
    equal(data.unreadElsewhere, 1);

    // The person who wrote the messages has nothing unread.
    equal(todayData(teammate.id, DAY, false).unread, 0);
  });

  test("a manager sees the team's deals closing this month and the team's quarter", () => {
    const manager = testPerson("Mirela Soto", true);
    const rep = testPerson("Rhea Lindqvist");
    const teammate = testPerson("Tobias Okafor");
    const stageId = testStage();
    const before = todayData(manager.id, DAY, true);

    const harbor = testDeal({
      ownerId: rep.id,
      stageId,
      name: "Harbor rollout",
      amountCents: 1200000,
      createdOn: "2020-03-02",
      expectedCloseOn: "2020-03-31",
    });

    const clinic = testDeal({
      ownerId: teammate.id,
      stageId,
      name: "Clinic expansion",
      amountCents: 1000050,
      createdOn: "2020-03-02",
      expectedCloseOn: "2020-03-20",
    });

    testDeal({
      ownerId: rep.id,
      stageId,
      name: "April renewal",
      amountCents: 400000,
      createdOn: "2020-03-02",
      expectedCloseOn: "2020-04-01",
    });

    testDeal({ ownerId: rep.id, stageId, name: "Stalled pilot", amountCents: 600000, createdOn: "2020-02-01" });

    testWon({ ownerId: rep.id, stageId, name: "Fleet contract", amountCents: 3000000, createdOn: "2020-01-06" }, "2020-02-10");
    testWon({ ownerId: rep.id, stageId, name: "Won tomorrow", amountCents: 700000, createdOn: "2020-01-06" }, "2020-03-12");
    testWon({ ownerId: rep.id, stageId, name: "Won last year", amountCents: 900000, createdOn: "2019-11-04" }, "2019-12-30");

    const data = todayData(manager.id, DAY, true);
    const ours = data.closing.filter((deal) => deal.id === harbor.id || deal.id === clinic.id);

    equal(ours.map((deal) => [deal.name, deal.owner, deal.close, deal.amount]), [
      ["Clinic expansion", "Tobias Okafor", "Mar 20, 2020", "$10,000.50"],
      ["Harbor rollout", "Rhea Lindqvist", "Mar 31, 2020", "$12,000"],
    ]);

    equal(data.closing.length - before.closing.length, 2);

    // The quiet deals are the manager's own, and the manager owns none.
    equal(data.quiet, []);

    // Won so far: Fleet contract. The win of tomorrow and the win of last
    // quarter are not in it. Weighted open: half of Harbor rollout and half
    // of Clinic expansion, each rounded to a cent. April is next quarter.
    equal((data.quarter?.wonCents ?? 0) - (before.quarter?.wonCents ?? 0), 3000000);
    equal((data.quarter?.weightedCents ?? 0) - (before.quarter?.weightedCents ?? 0), 600000 + 500025);
    equal(data.quarter?.forecastCents, (data.quarter?.wonCents ?? 0) + (data.quarter?.weightedCents ?? 0));
    equal(data.quarter?.quarter, "Q1 2020");
  });
});
