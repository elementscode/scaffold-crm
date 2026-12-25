import type { PageOptions } from "@elements/metrics-sales/models";
import { isManager } from "#app/shared/guard";
import { currentUserId } from "#app/shared/people";

/**
 * Whose deals the Forecast and Metrics pages count. A manager sees the
 * team's numbers. A rep sees their own: every figure is limited to the
 * deals they own, and the pages have no other person's row. A deal with no
 * activity in 14 days is stale, the same number of days the board marks a
 * card after.
 *
 * @server
 */
export function metricsScope(): PageOptions {
  if (isManager()) {
    return { staleDays: 14 };
  }

  return { ownerId: currentUserId() ?? undefined, staleDays: 14 };
}
