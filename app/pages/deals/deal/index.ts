import { Request, Response } from "@elements/app";
import { invoiceNumber, invoiceStateName, formatMoney, todayOn } from "@elements/accounting-invoices/models";
import { loadTimeline } from "@elements/crm-activities";
import type { SubjectLabel } from "@elements/crm-activities/models";
import { findDeal } from "@elements/crm-deals";
import load from "@elements/crm-deals/pages/deal";
import { openChat } from "@elements/work-chat";
import { loadTaskList } from "@elements/work-tasks";
import config from "#config";
import { mayReadInvoices, requireSales } from "#app/shared/guard";
import { COMPANY, DEAL, PERSON, invoiceHref } from "#app/shared/links";
import { invoiceOfDeal } from "#app/shared/sales/cash";
import { namesOf } from "#app/shared/sales/records";
import { TASK_PAGES } from "#app/shared/sales/words";
import { shellFor } from "#app/shared/shell";
import html from "./template";

/** The invoice a won deal made, as the deal's page links to it. */
export interface DealInvoice {
  href: string;

  /** "INV-0042". */
  number: string;

  /** "Draft", "Open", "Paid" and so on. */
  state: string;
  amount: string;
}

/* The invoice of a won deal, for a person who may open the invoices. */
function invoiceLine(deal: { id: string; companyId: string | null }): DealInvoice | null {
  if (!mayReadInvoices()) {
    return null;
  }

  const invoice = invoiceOfDeal(deal);

  if (invoice === null) {
    return null;
  }

  return {
    href: invoiceHref(invoice.id),
    number: invoiceNumber(invoice.number, config.accountingInvoices.numberPrefix),
    state: invoiceStateName(invoice, todayOn()),
    amount: formatMoney(invoice.totalCents, invoice.currency),
  };
}

/*
 * One deal. The deals package's page shows the deal and its history, and
 * this page puts three things of other packages on it: the deal's activity
 * timeline, the tasks about the deal, and the deal's conversation. Each is
 * live, read by its own package, and each package checks access itself. A
 * task added on the page is filed under the deal's company, so a deal whose
 * company is a typed name has no task list.
 */
export default function route(req: Request, res: Response) {
  requireSales();

  const data = load(req, res);
  const deal = findDeal(data.dealId);
  const subject = { kind: DEAL, id: deal.id };
  const related: SubjectLabel[] = [];

  // An activity logged on the deal can also be about its company and its
  // contact, so the same entry shows on their timelines.
  if (deal.companyId !== null) {
    related.push(...namesOf([{ kind: COMPANY, id: deal.companyId }]));
  }

  if (deal.contactId !== null) {
    related.push(...namesOf([{ kind: PERSON, id: deal.contactId }]));
  }

  return new html({
    shell: shellFor(req),
    data,
    timeline: loadTimeline(subject),
    related,
    chat: openChat(subject),
    tasks: deal.companyId === null ? null : loadTaskList(subject, deal.companyId, TASK_PAGES),
    invoice: invoiceLine(deal),
  });
}
