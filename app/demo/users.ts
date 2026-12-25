/*
 * The demo users. The sign-in page lists them on a card, and one click
 * signs in as one. Their rows come from the development migration
 * app/migrations/<time>-demo-company.migration.sql, which inserts the same
 * names, emails and roles: to change who the demo users are, edit this list
 * and that migration together.
 *
 * Roles are sets a user must hold in full: every page of the sales
 * application needs "sales". A sales manager also holds "manager" and sees
 * everyone's deals, the forecast, the invoices and the books. An admin also
 * holds "admin" and manages the pipelines, the users and the email pages. A
 * rep holds "sales" alone and changes the deals they own.
 */

/** One demo user and what the card says about them. */
export interface DemoUser {
  name: string;
  email: string;
  roles: string[];

  /** The word on the card's badge, such as "Owner". */
  label: string;
}

/** Every demo user signs in with this password. */
export const DEMO_PASSWORD = "demo-password";

export const DEMO_USERS: DemoUser[] = [
  {
    name: "Rosalind Penhaligon",
    email: "rosalind@crm.test",
    roles: ["sales", "manager", "admin"],
    label: "Owner",
  },
  {
    name: "Desmond Asante",
    email: "desmond@crm.test",
    roles: ["sales", "manager"],
    label: "Sales manager",
  },
  {
    name: "Imogen Ferreira",
    email: "imogen@crm.test",
    roles: ["sales"],
    label: "Sales rep",
  },
  {
    name: "Kwame Petrakis",
    email: "kwame@crm.test",
    roles: ["sales"],
    label: "Sales rep",
  },
  {
    name: "Odalys Zeller",
    email: "odalys@crm.test",
    roles: ["sales"],
    label: "Sales rep",
  },
  {
    name: "Emre Demirci",
    email: "emre@crm.test",
    roles: ["sales"],
    label: "Sales rep",
  },
];
