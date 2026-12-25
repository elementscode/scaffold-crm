import { recordActivity } from "@elements/crm-activities";
import { ActivityKind } from "@elements/crm-activities/models";
import * as crmDeals from "@elements/crm-deals";
import { DealChangeKind } from "@elements/crm-deals/models";
import type { DealEvent } from "@elements/crm-deals/models";
import { DEAL } from "#app/shared/links";
import { userName } from "#app/shared/people";

/*
 * The line a deal's timeline shows when the deal's stage or status changes:
 * "Moved to Proposal by Imogen Ferreira". The activities package draws a
 * system entry as one small grey line, leaves it out of the counts and of
 * the latest activity, and lets a reader hide the lines with "Show
 * updates". The demo data writes the same words for a deal's past changes
 * (app/migrations, "UPDATES").
 */

/* What happened to the deal, or null for a change that moved it nowhere. */
function whatHappened(event: DealEvent): string | null {
  switch (event.kind) {
    case DealChangeKind.Moved: {
      if (event.before !== null && event.before.stageId === event.deal.stageId) {
        return null;
      }

      const stage = crmDeals.listStages().find((listed) => listed.id === event.deal.stageId);

      return stage ? `Moved to ${stage.name}` : null;
    }

    case DealChangeKind.Won:
      return "Marked won";

    case DealChangeKind.Lost:
      return "Marked lost";

    case DealChangeKind.Reopened:
      return "Opened again";

    default:
      return null;
  }
}

/**
 * Writes the line for a change of a deal's stage or status, in the
 * transaction that changes the deal. The entry names the person who made
 * the change, or the deal's owner when the app's own code made it. A deal
 * with neither gets no line.
 *
 * @server
 */
export function recordDealUpdate(event: DealEvent): void {
  const what = whatHappened(event);
  const userId = event.byUserId ?? event.deal.ownerUserId;

  if (what === null || userId === null) {
    return;
  }

  const who = event.byUserId === null ? "" : userName(event.byUserId);

  recordActivity({
    kind: ActivityKind.System,
    loggedByUserId: userId,
    subject: who === "" ? what : `${what} by ${who}`,
    subjects: [{ kind: DEAL, id: event.deal.id }],
  });
}
