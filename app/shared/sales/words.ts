import { COMPANY_WORDS } from "@elements/work-clients/models";

/**
 * What every page of the companies package is told: say "Companies" and
 * "People" where a service business says clients and contacts, name the
 * menu's Contacts group over each page's title, and leave out
 * the hourly rate, the payment terms and the amounts, which a sales team
 * does not use. Each route passes it to the page's load.
 */
export const COMPANY_PAGES = { words: { ...COMPANY_WORDS, area: "Contacts" }, billing: false };

/**
 * What the pages and the task list of the tasks package are told: say
 * "Company" where a service business says client, and leave out the hours,
 * Billable and the hourly rate, because the app bills deals and no time.
 */
export const TASK_PAGES = {
  words: { area: "Work", client: "company", clients: "companies" },
  billing: false,
};
