import * as crmActivities from "@elements/crm-activities";
import * as crmDeals from "@elements/crm-deals";
import { DealStatus } from "@elements/crm-deals/models";
import { dayOf } from "@elements/metrics-sales";
import type { ClosedDeal, Day, OpenDeal, OwnerName, StageChange } from "@elements/metrics-sales/models";
import { salesPeople } from "#app/shared/people";

/*
 * The facts the sales metrics are counted from. The metrics package has no
 * table and does not know the deals package: setup/packages.ts passes it
 * these four functions, which read the deals and the latest activity on
 * each. The forecast, the Today page and the weekly email all count from
 * the same rows.
 */

/* The place of each stage in its pipeline, by the stage's id. */
function stageOrders(): Map<string, number> {
  return new Map(crmDeals.listStages().map((stage) => [stage.id, stage.position]));
}

/**
 * Every open deal, with its stage's chance to win and the day of the latest
 * activity logged on it.
 *
 * @server
 */
export function openDeals(): OpenDeal[] {
  const facts = crmDeals.openDealFacts();
  const orders = stageOrders();
  const latest = crmActivities.latestActivityAt("deal", facts.map((fact) => fact.id));

  return facts.map((fact) => {
    const last = latest[fact.id];

    return {
      id: fact.id,
      name: fact.name,
      ownerId: fact.ownerUserId,
      amountCents: fact.amountCents,
      expectedCloseOn: fact.expectedCloseOn,
      stageName: fact.stageName,
      stageOrder: orders.get(fact.stageId) ?? 0,
      probability: fact.winProbability,
      createdOn: fact.createdOn,
      lastActivityOn: last === undefined ? null : dayOf(last),
    };
  });
}

/** The deals won or lost in a range of days. @server */
export function closedDeals(fromDay: Day, toDay: Day): ClosedDeal[] {
  return crmDeals.closedDealFacts(fromDay, toDay).map((fact) => {
    return {
      id: fact.id,
      name: fact.name,
      ownerId: fact.ownerUserId,
      amountCents: fact.amountCents,
      createdOn: fact.createdOn,
      closedOn: fact.closedOn,
      won: fact.status === DealStatus.Won,
      lossReason: fact.lossReasonName,
    };
  });
}

/** The names of some owners. @server */
export function owners(ids: string[]): OwnerName[] {
  const wanted = new Set(ids);

  return salesPeople().filter((person) => wanted.has(person.id));
}

/**
 * Each time a deal entered a stage in a range of days, for the conversion
 * by stage of the team page. A closed deal's stages come with its facts,
 * and the open deals' are read in one query.
 *
 * @server
 */
export function stageChanges(fromDay: Day, toDay: Day): StageChange[] {
  const orders = stageOrders();
  const names = new Map(crmDeals.listStages().map((stage) => [stage.id, stage.name]));
  const changes: StageChange[] = [];

  function add(dealId: string, stageId: string, at: Date): void {
    const changedOn = dayOf(at);

    if (changedOn >= fromDay && changedOn <= toDay) {
      changes.push({
        dealId,
        stageName: names.get(stageId) ?? "",
        stageOrder: orders.get(stageId) ?? 0,
        changedOn,
      });
    }
  }

  // Every closed deal, whenever it closed: it may have entered a stage in
  // the range and closed after it.
  for (const fact of crmDeals.closedDealFacts(fromDay, "9999-12-31")) {
    for (const spell of fact.stages) {
      add(fact.id, spell.stageId, spell.enteredAt);
    }
  }

  const open = crmDeals.openDealFacts();
  const spells = crmDeals.stageSpells(open.map((fact) => fact.id));

  for (const fact of open) {
    for (const spell of spells[fact.id] ?? []) {
      add(fact.id, spell.stageId, spell.enteredAt);
    }
  }

  return changes;
}
