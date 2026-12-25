import { Request, Response } from "@elements/app";
import * as auth from "@elements/auth";
import { router as emailRouter } from "@elements/email/router";
import * as emails from "#app/dev/emails";
import home from "#app/pages/home";
import pay from "#app/pages/pay";
import today from "#app/pages/today";
import board from "#app/pages/deals/board";
import deals from "#app/pages/deals/table";
import newDeal from "#app/pages/deals/new";
import deal from "#app/pages/deals/deal";
import forecast from "#app/pages/sales/forecast";
import metrics from "#app/pages/sales/overview";
import metricsMonth from "#app/pages/sales/month";
import metricsTeam from "#app/pages/sales/team";
import companies from "#app/pages/companies/list";
import company from "#app/pages/companies/company";
import importPage from "#app/pages/companies/import";
import people from "#app/pages/people/list";
import person from "#app/pages/people/person";
import tasks from "#app/pages/work/tasks";
import task from "#app/pages/work/task";
import activities from "#app/pages/work/activities";
import inbox from "#app/pages/work/inbox";
import invoices from "#app/pages/invoices/list";
import invoice from "#app/pages/invoices/invoice";
import statements from "#app/pages/books/statements";
import journal from "#app/pages/books/journal";
import transaction from "#app/pages/books/transaction";
import accounts from "#app/pages/books/accounts";
import account from "#app/pages/books/account";
import booksCheck from "#app/pages/books/books-check";
import emailMessages from "#app/pages/email/messages";
import emailSuppressions from "#app/pages/email/suppressions";
import emailUnsubscribe from "#app/pages/email/unsubscribe";
import pipelines from "#app/pages/settings/pipelines";
import outcomes from "#app/pages/settings/outcomes";
import users from "#app/pages/users";
import continueSignIn from "#app/pages/sign-in/continue";
import signIn from "#app/pages/sign-in";
import signOut from "#app/pages/sign-out";
import signUp from "#app/pages/sign-up";
import forgot from "#app/pages/forgot-password";
import reset from "#app/pages/reset-password";
import twoFactorCode from "#app/pages/two-factor";
import twoFactorSetup from "#app/pages/account/two-factor-setup";
import { requireSales } from "#app/shared/guard";
import { PUBLIC, isBusiness, isPublic, routeTest } from "#app/shared/routes";

/*
 * Every route of the app, and the middleware in front of them. index.ts
 * mounts both on the app, and app/routes.test.ts reads the same list, so a
 * route cannot be added without the test seeing it.
 */

/** What a route answers with: a page's route function, or a package's router. */
type RouteHandler =
  | ((req: Request, res: Response) => unknown)
  | { handle(req: Request, res: Response): unknown; mount?: boolean };

/** One route: its path, what answers it, and its method when it takes only one. */
export interface Route {
  path: string;
  handler: RouteHandler;
  method?: string;
}

/** The app or a router: what the routes and the middleware are mounted on. */
export interface Mountable {
  use(fn: (req: Request, res: Response, next: () => Promise<void>) => Promise<void> | void): unknown;
  route(config: { path: string; handler: any; method?: string }): unknown;
}

export const ROUTES: Route[] = [
  // The public site. Its "Talk to sales" form adds a lead.
  { path: "/", handler: home },
  { path: "/pay/:token", handler: pay },

  // A reader of an email opens its unsubscribe link, and a mail program
  // posts to the same address. Amazon SNS posts delivery, bounce and
  // complaint notifications to the webhook.
  { path: "/email/unsubscribe/:token", handler: emailUnsubscribe },
  { path: "/email/hooks/*", handler: emailRouter },

  // Signing in. Signing out is a POST from the form of a "Sign out"
  // button, which a link or an image on another site cannot send, so a GET
  // is a 404.
  { path: "/signin", handler: signIn },
  { path: "/signout", handler: signOut, method: "post" },
  { path: "/signup", handler: signUp },
  { path: "/signin/continue", handler: continueSignIn },
  { path: "/password/forgot", handler: forgot },
  { path: "/password/reset/:token", handler: reset },
  { path: "/signin/verify", handler: twoFactorCode },
  { path: "/account/twofactor", handler: twoFactorSetup },

  // The sales application. A route with a fixed last segment comes before
  // the route with a parameter in its place.
  { path: "/b", handler: today },
  { path: "/b/pipeline", handler: board },
  { path: "/b/deals", handler: deals },
  { path: "/b/deals/new", handler: newDeal },
  { path: "/b/deals/:id", handler: deal },
  { path: "/b/forecast", handler: forecast },
  { path: "/b/metrics", handler: metrics },
  { path: "/b/metrics/team", handler: metricsTeam },
  { path: "/b/metrics/months/:month", handler: metricsMonth },
  { path: "/b/companies", handler: companies },
  { path: "/b/companies/:id", handler: company },
  { path: "/b/people", handler: people },
  { path: "/b/people/:id", handler: person },
  { path: "/b/import", handler: importPage },
  { path: "/b/tasks", handler: tasks },
  { path: "/b/tasks/:id", handler: task },
  { path: "/b/activities", handler: activities },
  { path: "/b/inbox", handler: inbox },
  { path: "/b/invoices", handler: invoices },
  { path: "/b/invoices/:id", handler: invoice },
  { path: "/b/books/statements", handler: statements },
  { path: "/b/books/journal", handler: journal },
  { path: "/b/books/transactions/:reference", handler: transaction },
  { path: "/b/books/accounts", handler: accounts },
  { path: "/b/books/accounts/:code", handler: account },
  { path: "/b/books/check", handler: booksCheck },
  { path: "/b/email/messages", handler: emailMessages },
  { path: "/b/email/suppressions", handler: emailSuppressions },
  { path: "/b/settings/pipelines", handler: pipelines },
  { path: "/b/settings/outcomes", handler: outcomes },
  { path: "/b/users", handler: users },
];

/**
 * A preview of each email. index.ts routes them on a local machine only.
 */
export const DEV_ROUTES: Route[] = [
  { path: "/dev/emails/weekly/rep", handler: emails.weeklyRep },
  { path: "/dev/emails/weekly/manager", handler: emails.weeklyManager },
  { path: "/dev/emails/mention", handler: emails.mention },
  { path: "/dev/emails/invoice", handler: emails.invoice },
  { path: "/dev/emails/reset", handler: emails.reset },
];

/* True for an address of a route that is not public, however the address is
   written. The preview routes count on every machine. */
const isGuarded = routeTest(
  [...ROUTES, ...DEV_ROUTES].map((route) => route.path).filter((path) => !PUBLIC.includes(path)),
);

/**
 * Who may open what. A route in the PUBLIC list of app/shared/routes.ts is
 * open to anyone: the company's home page, an invoice's public link and the
 * sign-in pages. Every other route needs a signed-in user, and a person
 * who is not signed in is sent to sign in. The sales application under /b
 * also needs the sales role. An address no route has is a 404.
 *
 * The path is req.parsedUrl.pathname, the address the router matches, so
 * the check and the router read one address however the request wrote it.
 * This is the redirect to the sign-in page and not the only check: every
 * route that is not public checks its own role in its first line, and each
 * package page checks its own action through the tables in
 * app/shared/guard.ts.
 *
 * @server
 */
export function gate(req: Request, res: Response, next: () => Promise<void>): Promise<void> | void {
  const path = req.parsedUrl.pathname;

  if (isPublic(path)) {
    return next();
  }

  // An address no route has is not a page to sign in for: the router
  // answers it with a 404, signed in or not.
  if (!isGuarded(path)) {
    return next();
  }

  if (!auth.currentUser()) {
    res.redirect("/signin", 302);

    return;
  }

  if (isBusiness(path)) {
    requireSales();
  }

  return next();
}

/**
 * Mounts the middleware and then the routes, in the order of the list.
 *
 * @server
 */
export function mount(target: Mountable, routes: Route[] = ROUTES): void {
  target.use(gate);

  for (const route of routes) {
    mountRoute(target, route);
  }
}

/**
 * Mounts one route.
 *
 * @server
 */
export function mountRoute(target: Mountable, route: Route): void {
  if (route.method) {
    target.route({ path: route.path, handler: route.handler, method: route.method });

    return;
  }

  target.route({ path: route.path, handler: route.handler });
}
