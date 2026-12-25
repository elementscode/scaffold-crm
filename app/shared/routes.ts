import { SALES } from "./access";

/*
 * The map of the app. The root of the domain is the public site: the
 * company's home page with its "Talk to sales" form, and the invoice a
 * customer opens from a link. The sales application, which the company's
 * own people use, is everything under /b.
 */

/** Where the sales application is mounted. */
export const BUSINESS = "/b";

/**
 * The routes anyone may open, signed in or not, each written exactly as
 * app/routes.ts routes it. A route that is not in this list needs a
 * signed-in user, so a new route is closed until it is added here.
 *
 * An invoice's public page and the unsubscribe page check the signed token
 * in their link instead of a session, the email webhook checks Amazon's
 * signature, and the route a sign in ends on sends a person who is not
 * signed in to the sign-in page itself.
 */
export const PUBLIC = [
  "/",
  "/pay/:token",
  "/email/unsubscribe/:token",
  "/email/hooks/*",
  "/signin",
  "/signout",
  "/signup",
  "/signin/continue",
  "/password/forgot",
  "/password/reset/:token",
  "/signin/verify",
];

/* A route as a test of a path: ":name" is one segment, and a "/*" at the
   end is the route's own path and everything under it. */
function matcherOf(route: string): RegExp {
  const under = route.endsWith("/*");
  const base = under ? route.slice(0, -2) : route;

  const source = base
    .split("/")
    .map((segment) => (segment.startsWith(":") ? "[^/]+" : segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
    .join("/");

  return new RegExp(under ? `^${source}(/.*)?$` : `^${source}$`);
}

const PUBLIC_MATCHERS = PUBLIC.map(matcherOf);

/* No public path is longer than this, so a longer one is tested by no expression. */
const MAX_PATH = 2048;

/**
 * True for a path anyone may open. The path is the one the router matches,
 * req.parsedUrl.pathname, and it is compared as it is written: another
 * case, a slash at the end or an encoded slash is not a public path.
 */
export function isPublic(path: string): boolean {
  if (path.length > MAX_PATH) {
    return false;
  }

  return PUBLIC_MATCHERS.some((matcher) => matcher.test(path));
}

/* A path as loosely as a router or a proxy could read it: decoded, in lower
   case, with no empty segment, no "." segment and no slash at the end. */
function loosely(path: string): string {
  let text = path;

  try {
    text = decodeURIComponent(path);
  } catch {
    // A path that does not decode is tested as it is written.
  }

  const segments = text.toLowerCase().split("/").filter((segment) => segment !== "" && segment !== ".");

  return `/${segments.join("/")}`;
}

/**
 * A test of a path against some routes, each written as app/routes.ts routes
 * it. It is true for every way of writing a route's address, so "/B",
 * "/b/" and "/b%2Fdeals" are all routes of the sales application. The
 * middleware asks it whether an address is a page that needs a sign-in, and
 * an address no route has goes on to the router's 404.
 */
export function routeTest(routes: string[]): (path: string) => boolean {
  const matchers = routes.map(matcherOf);

  return (path: string) => {
    if (path.length > MAX_PATH) {
      return false;
    }

    const loose = loosely(path);

    return matchers.some((matcher) => matcher.test(path) || matcher.test(loose));
  };
}

/** True for a page of the sales application. */
export function isBusiness(path: string): boolean {
  return path === BUSINESS || path.startsWith(`${BUSINESS}/`);
}

/** True for a user who works in sales, the only people the app has. */
export function isSales(roles: string[]): boolean {
  return SALES.every((role) => roles.includes(role));
}

/**
 * Where a person lands after signing in: the sales application. A user with
 * no sales role, whom an admin has not given a role yet, lands on the public
 * site.
 */
export function landingFor(roles: string[]): string {
  return isSales(roles) ? BUSINESS : "/";
}
