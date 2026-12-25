import { ForbiddenError, ValidationError } from "@elements/app";
import * as accountingInvoices from "@elements/accounting-invoices";
import { InvoiceStatus } from "@elements/accounting-invoices/models";
import type { BillTo, InvoiceWithLines } from "@elements/accounting-invoices/models";
import * as auth from "@elements/auth";
import { DealChangeKind } from "@elements/crm-deals/models";
import type { Deal, DealEvent } from "@elements/crm-deals/models";
import * as workClients from "@elements/work-clients";
import type { Client } from "@elements/work-clients/models";
import { findCompany } from "#app/shared/directory";
import { mayVoidInvoices } from "#app/shared/guard";

/*
 * Lead to cash. A deal that is won makes its company a customer and becomes
 * an invoice for its amount, and a deal that is opened again takes that
 * invoice back, which a rep may do while the invoice is a draft and a
 * manager also once it is sent. A company that became a customer stays one. setup/packages.ts
 * passes dealChanged to the deals package as its onDealChanged hook, which
 * runs inside the transaction that writes the deal: the deal and its invoice
 * are written together or not at all.
 */

/** What an invoice line of a won deal names as its source. */
export const DEAL_SOURCE = "deal";

/** The name and address an invoice to a company is sent to. */
export function billToOf(company: Client): BillTo {
  return {
    name: company.name,
    email: company.billingEmail,
    line1: company.addressLine1,
    line2: company.addressLine2,
    city: company.city,
    region: company.region,
    postalCode: company.postalCode,
    country: company.country,
  };
}

/**
 * The invoice a won deal made, or null when it made none. The invoice's one
 * line names the deal as its source, and an invoice that was made void no
 * longer counts.
 *
 * @server
 */
export function invoiceOfDeal(deal: Pick<Deal, "id" | "companyId">): InvoiceWithLines | null {
  if (deal.companyId === null) {
    return null;
  }

  for (const listed of accountingInvoices.listInvoices({ clientId: deal.companyId })) {
    if (listed.status === InvoiceStatus.Void) {
      continue;
    }

    const invoice = accountingInvoices.findInvoice(listed.id);

    if (invoice.lines.some((line) => line.source === DEAL_SOURCE && line.sourceId === deal.id)) {
      return invoice;
    }
  }

  return null;
}

/**
 * A deal was won: a draft invoice to its company for the deal's amount. A
 * manager reads the draft, sets its due day and sends it from the Invoices
 * page. A deal with no company of the directory, or with no amount, makes
 * no invoice, and winning a deal twice makes one.
 *
 * @server
 */
export function draftInvoiceFor(deal: Deal): InvoiceWithLines | null {
  if (deal.companyId === null || deal.amountCents <= 0) {
    return null;
  }

  const company = findCompany(deal.companyId);

  if (company === null) {
    return null;
  }

  const existing = invoiceOfDeal(deal);

  if (existing !== null) {
    return existing;
  }

  return accountingInvoices.createInvoice({
    clientId: company.id,
    billTo: billToOf(company),
    lines: [
      {
        description: deal.name,
        quantity: 1,
        unitPriceCents: deal.amountCents,
        source: DEAL_SOURCE,
        sourceId: deal.id,
      },
    ],
  });
}

/**
 * A won deal was opened again. Its invoice goes the way its state allows: a
 * draft is deleted, and a sent invoice nobody has paid is made void, which
 * reverses its entry in the books. An invoice with a payment is money the
 * company received, so the deal stays won: the throw undoes the reopen.
 *
 * A sent invoice is in the books, and making one void is a manager's by the
 * invoices' table in app/shared/guard.ts. So a rep opens their own won deal
 * again only while its invoice is a draft. Once the invoice is sent, a
 * signed-in person who may not make an invoice void is refused: the throw
 * undoes the reopen, so the deal stays won, the invoice stays sent and
 * nothing is posted. Server code with nobody signed in, such as a job, is
 * not asked.
 *
 * @server
 */
export function takeBackInvoiceFor(deal: Deal): void {
  const invoice = invoiceOfDeal(deal);

  if (invoice === null) {
    return;
  }

  if (invoice.status !== InvoiceStatus.Draft && auth.currentUser() !== undefined && !mayVoidInvoices()) {
    throw new ForbiddenError();
  }

  if (invoice.payments.length > 0) {
    throw new ValidationError("This deal's invoice has a payment, so the deal stays won.");
  }

  if (invoice.status === InvoiceStatus.Draft) {
    accountingInvoices.removeDraft(invoice.id);

    return;
  }

  accountingInvoices.voidInvoice(invoice.id);
}

/**
 * The deals package's onDealChanged hook.
 *
 * @server
 */
export function dealChanged(event: DealEvent): void {
  switch (event.kind) {
    case DealChangeKind.Won:
      if (event.deal.companyId !== null && findCompany(event.deal.companyId) !== null) {
        workClients.markCustomer(event.deal.companyId);
      }

      draftInvoiceFor(event.deal);

      break;

    case DealChangeKind.Reopened:
      if (event.before !== null && event.before.status === "won") {
        takeBackInvoiceFor(event.deal);
      }

      break;

    default:
      break;
  }
}
