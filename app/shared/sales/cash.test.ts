import { db, test, equal, throws } from "@elements/app";
import * as accountingInvoices from "@elements/accounting-invoices";
import { InvoiceStatus, PaymentMethod } from "@elements/accounting-invoices/models";
import * as ledger from "@elements/accounting-ledger";
import * as auth from "@elements/auth";
import * as crmDeals from "@elements/crm-deals";
import { DealStatus } from "@elements/crm-deals/models";
import type { Deal } from "@elements/crm-deals/models";
import * as metricsSales from "@elements/metrics-sales";
import * as workClients from "@elements/work-clients";
import { ClientLifecycle } from "@elements/work-clients/models";
import { closedDeals } from "./facts";
import { invoiceOfDeal } from "./cash";

/*
 * Lead to cash, end to end, through the same functions the pages call: a
 * manager wins a deal, sends its invoice and records the payment, and the
 * invoice, the books and the sales metrics all show the deal's amount.
 */

const AMOUNT = 1234500;

/* Signs in as a new sales manager, who may win deals, send invoices and record payments. */
function signInManager(): string {
  const user = auth.createUser({ email: "cash-test@example.com", name: "Cash Test", roles: ["sales", "manager"] });

  auth.signIn(user.id);

  return user.id;
}

/* A company of the directory, written as the companies package stores one. */
function testCompany(name: string): string {
  return db.query<{ id: string }>`
    insert into workClients.clients (
      name,
      billingEmail,
      defaultRateCents,
      lifecycle
    ) values (
      ${name},
      'ap@example.com',
      0,
      'prospect'
    )
    returning id
  `.firstOrThrow("the company was not inserted").id;
}

/* An open deal of the signed-in person with a company and an amount. */
function testDeal(companyId: string | null, amountCents: number = AMOUNT): Deal {
  return crmDeals.createDeal({
    name: "Cash test deal",
    amountCents,
    companyId: companyId ?? undefined,
    companyName: companyId === null ? "A typed name" : undefined,
  });
}

test("lead to cash", () => {
  test("a won deal makes its company a customer and drafts one invoice to it for the deal's amount", () => {
    signInManager();

    const companyId = testCompany("Cash Test Company One");
    const deal = testDeal(companyId);

    equal(invoiceOfDeal(deal), null);
    equal(workClients.findClient(companyId).lifecycle, ClientLifecycle.Prospect);

    const won = crmDeals.winDeal(deal.id);
    const invoice = invoiceOfDeal(won);

    equal(won.status, DealStatus.Won);
    equal(workClients.findClient(companyId).lifecycle, ClientLifecycle.Customer);
    equal(invoice?.status, InvoiceStatus.Draft);
    equal(invoice?.totalCents, AMOUNT);
    equal(invoice?.billToName, "Cash Test Company One");
    equal(invoice?.lines.length, 1);
    equal(invoice?.lines[0].description, "Cash test deal");
    equal(invoice?.lines[0].source, "deal");
    equal(invoice?.lines[0].sourceId, deal.id);
  });

  test("a deal with no company of the directory, or with no amount, is won with no invoice", () => {
    signInManager();

    const typed = crmDeals.winDeal(testDeal(null).id);
    const nothing = crmDeals.winDeal(testDeal(testCompany("Cash Test Company Two"), 0).id);

    equal(typed.status, DealStatus.Won);
    equal(invoiceOfDeal(typed), null);
    equal(invoiceOfDeal(nothing), null);
  });

  test("a won deal of a company with no billing email, as a lead from the public form has none, drafts its invoice", () => {
    signInManager();

    const companyId = testCompany("Cash Test Company No Email");

    db.query`update workClients.clients set billingEmail = null where id = ${companyId}`;

    const won = crmDeals.winDeal(testDeal(companyId).id);
    const invoice = invoiceOfDeal(won);

    equal(won.status, DealStatus.Won);
    equal(invoice?.status, InvoiceStatus.Draft);
    equal(invoice?.billToEmail, null);
    equal(invoice?.totalCents, AMOUNT);
  });

  test("sending the invoice and recording its payment move the books by the deal's amount", () => {
    signInManager();

    const deal = crmDeals.winDeal(testDeal(testCompany("Cash Test Company Three")).id);
    const draft = invoiceOfDeal(deal);

    if (draft === null) {
      throw new Error("the won deal made no invoice");
    }

    const before = {
      receivable: ledger.ledgerBalance("1100", "2199-12-31"),
      sales: ledger.ledgerBalance("4000", "2199-12-31"),
      checking: ledger.ledgerBalance("1010", "2199-12-31"),
    };

    accountingInvoices.sendInvoice(draft.id);

    equal(Math.abs(ledger.ledgerBalance("1100", "2199-12-31") - before.receivable), AMOUNT);
    equal(Math.abs(ledger.ledgerBalance("4000", "2199-12-31") - before.sales), AMOUNT);
    equal(ledger.ledgerBalance("1010", "2199-12-31"), before.checking);

    accountingInvoices.addPayment({ invoiceId: draft.id, amountCents: AMOUNT, method: PaymentMethod.BankTransfer });

    equal(ledger.ledgerBalance("1100", "2199-12-31"), before.receivable);
    equal(ledger.ledgerBalance("1010", "2199-12-31") - before.checking, AMOUNT);
    equal(Math.abs(ledger.ledgerBalance("4000", "2199-12-31") - before.sales), AMOUNT);
    equal(accountingInvoices.findInvoice(draft.id).balanceCents, 0);
    equal(ledger.verify().ok, true);
  });

  test("the sales metrics count the won deal from the same row", () => {
    signInManager();

    const today = metricsSales.today();
    const wonBefore = closedDeals(today, today).filter((closed) => closed.won);
    const deal = crmDeals.winDeal(testDeal(testCompany("Cash Test Company Four")).id);
    const won = closedDeals(today, today).filter((closed) => closed.won);

    equal(won.length, wonBefore.length + 1);
    equal(won.find((closed) => closed.id === deal.id)?.amountCents, invoiceOfDeal(deal)?.totalCents);
  });

  test("reopening a won deal deletes its draft invoice", () => {
    signInManager();

    const deal = crmDeals.winDeal(testDeal(testCompany("Cash Test Company Five")).id);
    const draft = invoiceOfDeal(deal);
    const reopened = crmDeals.reopenDeal(deal.id);

    equal(reopened.status, DealStatus.Open);
    equal(invoiceOfDeal(reopened), null);
    equal(throws(() => accountingInvoices.findInvoice(String(draft?.id))) instanceof Error, true);
  });

  test("reopening a won deal makes its sent invoice void and reverses its entry", () => {
    signInManager();

    const deal = crmDeals.winDeal(testDeal(testCompany("Cash Test Company Six")).id);
    const draft = invoiceOfDeal(deal);
    const before = ledger.ledgerBalance("1100", "2199-12-31");

    accountingInvoices.sendInvoice(String(draft?.id));
    crmDeals.reopenDeal(deal.id);

    equal(accountingInvoices.findInvoice(String(draft?.id)).status, InvoiceStatus.Void);
    equal(ledger.ledgerBalance("1100", "2199-12-31"), before);
    equal(invoiceOfDeal(deal), null);

    // Winning it again drafts a new invoice.
    equal(invoiceOfDeal(crmDeals.winDeal(deal.id))?.status, InvoiceStatus.Draft);
  });

  test("a won deal whose invoice has a payment cannot be reopened", () => {
    signInManager();

    const deal = crmDeals.winDeal(testDeal(testCompany("Cash Test Company Seven")).id);
    const draft = invoiceOfDeal(deal);

    accountingInvoices.sendInvoice(String(draft?.id));
    accountingInvoices.addPayment({ invoiceId: String(draft?.id), amountCents: 50000, method: PaymentMethod.Check });

    const refused = throws(() => crmDeals.reopenDeal(deal.id)) as Error;

    equal(refused.message, "This deal's invoice has a payment, so the deal stays won.");
    equal(crmDeals.findDeal(deal.id).status, DealStatus.Won);
  });
});
