import config from "#config";
import * as accountingInvoices from "@elements/accounting-invoices";
import { invoiceNumber, invoiceStateName, todayOn } from "@elements/accounting-invoices/models";
import * as crmDeals from "@elements/crm-deals";
import { dealStatusName, formatCents, formatDate } from "@elements/crm-deals/models";
import type { Deal } from "@elements/crm-deals/models";
import type { Client, ClientSection } from "@elements/work-clients/models";
import { mayReadInvoices } from "#app/shared/guard";
import { dealHref, invoiceHref } from "#app/shared/links";
import { userName } from "#app/shared/people";

/*
 * What the companies package shows about a company that it does not hold
 * itself: its deals from the deals package and, for a person who may open
 * the invoices, its invoices from the invoices package.
 */

/* The invoices of a company as a card, the newest first. */
function invoicesSection(company: Client): ClientSection {
  const today = todayOn();

  return {
    title: "Invoices",
    columns: [{ label: "Invoice" }, { label: "Status" }, { label: "Due" }, { label: "Amount", align: "end" }],
    rows: accountingInvoices.listInvoices({ clientId: company.id }).map((invoice) => {
      return {
        href: invoiceHref(invoice.id),
        cells: [
          invoiceNumber(invoice.number, config.accountingInvoices.numberPrefix),
          invoiceStateName(invoice, today),
          dayLabel(invoice.dueOn),
          formatCents(invoice.totalCents, invoice.currency),
        ],
      };
    }),
    empty: "No invoices for this company yet.",
  };
}

/** Every deal with a company, the open ones first and then the latest to close. @server */
export function dealsOfCompany(companyId: string): Deal[] {
  return crmDeals
    .listDeals({}, "created", true)
    .filter((deal) => deal.companyId === companyId)
    .sort((a, b) => Number(a.status !== "open") - Number(b.status !== "open"));
}

/* "Dec 14, 2026" for a day, and nothing for no day. */
function dayLabel(day: string | null): string {
  return day === null ? "" : formatDate(day);
}

/* Where a deal is: its stage while it is open, and then how it ended. */
function stageOrStatus(deal: Deal, stages: Map<string, string>): string {
  return deal.status === "open" ? stages.get(deal.stageId) ?? "" : dealStatusName(deal.status);
}

/**
 * The cards a company's page shows after its people: the company's deals
 * and, for a manager, its invoices.
 *
 * @server
 */
export function companySections(company: Client): ClientSection[] {
  const currency = config.crmDeals.currency;
  const stages = new Map(crmDeals.listStages().map((stage) => [stage.id, stage.name]));
  const deals = dealsOfCompany(company.id);

  return [
    {
      title: "Deals",
      href: `/b/deals/new?company=${company.id}`,
      hrefLabel: "Add a deal",
      columns: [
        { label: "Deal" },
        { label: "Stage" },
        { label: "Owner" },
        { label: "Close" },
        { label: "Amount", align: "end" },
      ],
      rows: deals.map((deal) => {
        return {
          href: dealHref(deal.id),
          cells: [
            deal.name,
            stageOrStatus(deal, stages),
            userName(deal.ownerUserId),
            dayLabel(deal.closedOn ?? deal.expectedCloseOn),
            formatCents(deal.amountCents, currency),
          ],
        };
      }),
      empty: "No deals with this company yet.",
    },
    ...(mayReadInvoices() ? [invoicesSection(company)] : []),
  ];
}
