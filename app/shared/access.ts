/* Who may open each part of the app. Roles are intersecting sets: a check
   names the roles it requires, and the signed-in user needs every one. */

/** The role every page of the sales application requires. A sales rep holds this one alone. */
export const SALES = ["sales"];

/** The roles of a sales manager: everyone's deals, the forecast, the invoices and the books. */
export const MANAGER = ["sales", "manager"];

/** The roles the pipelines, users and email pages require. */
export const ADMIN = ["sales", "admin"];
