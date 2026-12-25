import "../../setup";
import { today } from "@elements/metrics-sales";
import { weekStart } from "@elements/work-tasks/models";
import { sendWeeklyEmail } from "#app/jobs/weekly-email";
import { team } from "#app/shared/people";

/*
 * Sends this week's email to every person of the sales team now, without
 * waiting for Monday:
 *
 *   elements run app/scripts/weekly-email.ts
 *
 * It does what the Monday job does, in this process. A person who already
 * has this week's email is sent nothing, so it is safe to run twice. In
 * development no email leaves the machine: each one is on the Sent Email
 * page, and its preview is at /dev/emails/weekly/rep and
 * /dev/emails/weekly/manager.
 */
function main(): void {
  const weekStartsOn = weekStart(today());

  for (const member of team()) {
    const sent = sendWeeklyEmail(member.id, weekStartsOn);

    console.log(`${member.email}: ${sent?.outcome ?? "skipped"}`);
  }

  process.exit(0);
}

main();
