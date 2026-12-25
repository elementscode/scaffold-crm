import { Request } from "@elements/app";
import * as email from "@elements/email";
import { today } from "@elements/metrics-sales";
import { weekStart } from "@elements/work-tasks/models";
import InvoiceEmail from "#app/emails/invoice";
import MentionEmail from "#app/emails/mention";
import ResetEmail from "#app/emails/reset";
import { weeklyEmail } from "#app/jobs/weekly-email";
import { requireSignedIn } from "#app/shared/guard";
import { team } from "#app/shared/people";
import type { TeamMember } from "#app/shared/people";

/*
 * A preview of each email the app sends, so an email is looked at in a
 * browser before any is sent. index.ts routes them under /dev/emails on a
 * local machine only.
 *
 * The two weekly emails are the real ones, counted now for the first rep
 * and the first manager of the sales team, so a person reads theirs
 * without waiting for Monday. The others are drawn with sample values.
 */

/* The first person of the team who is, or is not, a manager. With nobody
   in the database yet the email is drawn for a sample person, whose week
   is empty. */
function firstOf(manager: boolean): TeamMember {
  const found = team().find((member) => member.manager === manager);

  return found ?? {
    id: "0195f3a0-0000-7000-8000-000000000002",
    name: "Ada Example",
    email: "ada@example.com",
    manager,
  };
}

export function weeklyRep(req: Request) {
  requireSignedIn();

  return weeklyEmail(firstOf(false), weekStart(today())).body;
}

export function weeklyManager(req: Request) {
  requireSignedIn();

  return weeklyEmail(firstOf(true), weekStart(today())).body;
}

export function mention(req: Request) {
  requireSignedIn();

  return new MentionEmail({
    layout: email.layoutData(),
    data: {
      by: "Imogen Ferreira",
      record: "Emberly Bakery Rack System",
      text: "@Desmond Asante the customer asked for the quote by Friday. Can you approve the price today?",
      url: "/b/deals/0195f3a0-0000-7000-8000-000000000004",
    },
  });
}

export function invoice(req: Request) {
  requireSignedIn();

  return new InvoiceEmail({
    layout: email.layoutData(),
    data: {
      to: "ap@emberlybakery.test",
      name: "Emberly Bakery",
      subject: "Invoice INV-0099 from CRM",
      summary: "Invoice INV-0099 from CRM is for $5,000.00, due Jan 17, 2027.",
      token: "sample",
      invoiceId: "0195f3a0-0000-7000-8000-000000000001",
      idempotencyKey: "invoice:sample",
    },
    url: "/pay/sample",
  });
}

export function reset(req: Request) {
  requireSignedIn();

  return new ResetEmail({
    layout: email.layoutData(),
    data: {
      to: "imogen@crm.test",
      name: "Imogen Ferreira",
      subject: "Reset your password",
      token: "sample",
      minutes: 60,
      userId: "0195f3a0-0000-7000-8000-000000000002",
      resetId: "0195f3a0-0000-7000-8000-000000000003",
    },
    url: "/password/reset/sample",
  });
}
