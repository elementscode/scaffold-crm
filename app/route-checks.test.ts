import { Request, Response, test, equal, session, throws } from "@elements/app";
import * as auth from "@elements/auth";
import { CrmDealsAction, DealsScope } from "@elements/crm-deals/models";
import type { DealsRequest } from "@elements/crm-deals/models";
import { authorizeCrmDeals } from "#app/shared/guard";
import { PUBLIC, isBusiness } from "#app/shared/routes";
import { DEV_ROUTES, ROUTES, Route } from "./routes";

/*
 * The routes' own checks, with no middleware. The test reads the app's list
 * of routes and calls the page of each route that is not public, as a
 * person who is not signed in and as a user with no role. A route added to
 * the list with no check of its own fails here.
 */

const ALL: Route[] = [...ROUTES, ...DEV_ROUTES];

/* The routes that are not in the PUBLIC list: each needs a signed-in user. */
const GUARDED = ALL.filter((route) => !PUBLIC.includes(route.path));

/* The guarded routes every signed-in person has, whatever their role. */
const SIGNED_IN = [
  "/account/twofactor",
  "/dev/emails/weekly/rep",
  "/dev/emails/weekly/manager",
  "/dev/emails/mention",
  "/dev/emails/invoice",
  "/dev/emails/reset",
];

let made = 0;

/* A user no other test has made, with the roles given, signed in to the test's session. Returns their id. */
function signInAs(roles: string[]): string {
  made += 1;

  const user = auth.createUser({
    email: `route-checks-${made}-${Date.now()}@example.test`,
    name: "Routes Test",
    roles,
  });

  session.login(user.id);

  return user.id;
}

/*
 * Calls a route's own page as a request for its path, and returns the
 * status of the error it throws, or 200 when it throws none.
 */
async function open(route: Route): Promise<number> {
  const request = {
    method: "GET",
    url: route.path,
    originalUrl: route.path,
    parsedUrl: new URL(route.path, "http://localhost"),
    headers: {},
    params: {},
    path: {},
    query: {},
  } as unknown as Request;

  const response = {} as Response;

  try {
    if (typeof route.handler === "function") {
      await route.handler(request, response);
    } else {
      await route.handler.handle(request, response);
    }
  } catch (error) {
    return (error as { statusCode?: number }).statusCode ?? 500;
  }

  return 200;
}

/* The status of the error a call throws. A call that returns fails the test. */
function statusOf(call: () => unknown): number | undefined {
  return (throws(call) as Error & { statusCode?: number }).statusCode;
}

test("the routes' own checks, with no middleware", () => {
  test("every route is either in the public list or checks the person itself", () => {
    equal(ALL.length, 48);
    equal(GUARDED.length, 37);
    equal(PUBLIC.length, 11);

    // The public list names routes of the app and nothing else.
    equal(PUBLIC.filter((path) => !ALL.some((route) => route.path === path)), []);

    // Every guarded route is a page of the sales application or one of the
    // six every signed-in person has.
    const others = GUARDED.filter((route) => !isBusiness(route.path)).map((route) => route.path);

    equal(others.sort(), [...SIGNED_IN].sort());
    equal(GUARDED.filter((route) => isBusiness(route.path)).length, 31);
  });

  test("a person who is not signed in is refused by every route that is not public", async () => {
    for (const route of GUARDED) {
      equal(await open(route), 401, route.path);
    }
  });

  test("a user with no role is refused by every route of the sales application", async () => {
    signInAs([]);

    for (const route of GUARDED.filter((each) => isBusiness(each.path))) {
      equal(await open(route), 403, route.path);
    }
  });
});

test("the deals' hook compares a deal's owner with the signed-in person", () => {
  const OTHER = "0195f3a0-0000-7000-8000-00000000000a";

  test("nobody signed in is refused whatever the request says, with no owner on either side too", () => {
    const requests = [
      { userId: null, ownerUserId: null },
      { userId: undefined, ownerUserId: undefined },
      { userId: OTHER, ownerUserId: OTHER },
      {},
    ] as unknown as DealsRequest[];

    for (const about of requests) {
      equal(statusOf(() => authorizeCrmDeals(CrmDealsAction.ManageDeals, about)), 401);
      equal(statusOf(() => authorizeCrmDeals(CrmDealsAction.Read, about)), 401);
    }
  });

  test("a rep changes their own deal and a deal nobody owns, and no request makes another person's deal theirs", () => {
    const me = signInAs(["sales"]);

    const scope = DealsScope.One;

    equal(authorizeCrmDeals(CrmDealsAction.ManageDeals, { userId: me, ownerUserId: me, scope }), true);
    equal(authorizeCrmDeals(CrmDealsAction.ManageDeals, { userId: me, ownerUserId: null, scope }), true);
    equal(authorizeCrmDeals(CrmDealsAction.ManageDeals, { userId: me, ownerUserId: OTHER, scope }), false);

    // A request that names the deal's owner as its user, or names nobody on
    // either side, is still another person's deal.
    equal(authorizeCrmDeals(CrmDealsAction.ManageDeals, { userId: OTHER, ownerUserId: OTHER, scope }), false);

    const empty = { userId: undefined, ownerUserId: undefined, scope } as unknown as DealsRequest;

    equal(authorizeCrmDeals(CrmDealsAction.ManageDeals, empty), false);
  });
});
