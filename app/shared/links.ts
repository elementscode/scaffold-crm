/*
 * The address of each record's page, in one place. app/routes.ts routes these
 * pages, and every template that links to a deal, a company, a person, a
 * task or an invoice asks here, so a route is renamed in two files. The file
 * imports nothing, so a template uses it in the browser.
 */

/** The kinds of record a timeline or a conversation is about. */
export const DEAL = "deal";
export const COMPANY = "company";
export const PERSON = "person";

export function dealHref(id: string): string {
  return `/b/deals/${id}`;
}

export function companyHref(id: string): string {
  return `/b/companies/${id}`;
}

export function personHref(id: string): string {
  return `/b/people/${id}`;
}

export function taskHref(id: string): string {
  return `/b/tasks/${id}`;
}

export function invoiceHref(id: string): string {
  return `/b/invoices/${id}`;
}

/** The page of a record, or null for a kind of record the app has no page for. */
export function recordHref(kind: string, id: string): string | null {
  switch (kind) {
    case DEAL:
      return dealHref(id);

    case COMPANY:
      return companyHref(id);

    case PERSON:
      return personHref(id);

    default:
      return null;
  }
}
