import { test, equal } from "@elements/app";
import * as auth from "@elements/auth";
import { latestActivityAt, listActivitiesPage } from "@elements/crm-activities";
import { ActivityKind } from "@elements/crm-activities/models";
import * as crmDeals from "@elements/crm-deals";
import { DEAL, COMPANY, PERSON } from "#app/shared/links";
import { recordOf } from "./records";

/*
 * The lines the app writes on a deal's timeline, through the deals package's
 * onDealChanged hook as setup/packages.ts passes it, and the record a next
 * step is about.
 */

/* The subjects of the updates on a deal's timeline, the earliest first. */
function updatesOf(dealId: string): string[] {
  const page = listActivitiesPage({ subject: { kind: DEAL, id: dealId }, kind: ActivityKind.System }, 1, 20);

  return page.rows.map((row) => row.subject).reverse();
}

test("deal updates", () => {
  test("a stage move, a win and a reopen each write one line that names the person", () => {
    const user = auth.createUser({ email: "updates-test@example.com", name: "Updates Test", roles: ["sales", "manager"] });

    auth.signIn(user.id);

    const deal = crmDeals.createDeal({ name: "Updates test deal", companyName: "A typed name" });
    const stages = crmDeals.listStages().filter((stage) => stage.archivedAt === null);
    const next = stages.find((stage) => stage.id !== deal.stageId);

    equal(updatesOf(deal.id), []);

    crmDeals.moveDeal(deal.id, next!.id);
    crmDeals.winDeal(deal.id);
    crmDeals.reopenDeal(deal.id);

    equal(updatesOf(deal.id), [
      `Moved to ${next!.name} by Updates Test`,
      "Marked won by Updates Test",
      "Opened again by Updates Test",
    ]);
  });

  test("an update is no activity of a person, so the deal still reads as one nobody contacted", () => {
    const user = auth.createUser({ email: "updates-quiet@example.com", name: "Updates Quiet", roles: ["sales", "manager"] });

    auth.signIn(user.id);

    const deal = crmDeals.createDeal({ name: "Updates quiet deal", companyName: "A typed name" });

    crmDeals.winDeal(deal.id);

    equal(updatesOf(deal.id).length, 1);
    equal(latestActivityAt(DEAL, [deal.id])[deal.id], undefined);
  });

  test("a next step is about the deal, or with no deal the person, or with neither the company", () => {
    const deal = { kind: DEAL, id: "d" };
    const company = { kind: COMPANY, id: "c" };
    const person = { kind: PERSON, id: "p" };

    equal(recordOf([company, person, deal]), deal);
    equal(recordOf([company, person]), person);
    equal(recordOf([company]), company);
    equal(recordOf([{ kind: "invoice", id: "i" }]), null);
  });
});
