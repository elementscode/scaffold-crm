import { Request, Response, Router, test, equal, assert, session } from "@elements/app";
import * as auth from "@elements/auth";
import forbiddenPage from "#app/pages/errors/forbidden/template";
import { PUBLIC, isBusiness, isPublic } from "#app/shared/routes";
import { DEV_ROUTES, ROUTES, Route, gate } from "./routes";

/*
 * The middleware of app/routes.ts, tested as the app runs it: on a router
 * of the Elements Router class, in front of every route of the app's own
 * list. Each route's page is replaced by a marker that records the route
 * that ran, so a test reads what the middleware let through and nothing
 * else. The pages' own checks are tested apart, with no middleware, in
 * app/route-checks.test.ts.
 */

const ALL: Route[] = [...ROUTES, ...DEV_ROUTES];

/* What a request came to: a status, where a redirect leads, and the route whose page ran. */
interface Outcome {
  status: number;
  location: string;
  ran: string;
}

/* How Elements reads a request's address before a router sees it: slashes
   at the start are one slash, and the rest is read as a URL. */
function asElementsReads(raw: string): URL {
  const collapsed = raw.startsWith("//") ? raw.replace(/^\/+/, "/") : raw;

  try {
    return new URL(collapsed, "http://localhost");
  } catch {
    return new URL("/", "http://localhost");
  }
}

/* The same address read as a URL with nothing done first, which is how the
   middleware read it before it used the router's own address. */
function asWritten(raw: string): URL {
  try {
    return new URL(raw, "http://localhost");
  } catch {
    return new URL("/", "http://localhost");
  }
}

let made = 0;

/* A user no other test has made, with the roles given, signed in to the test's session. */
function signInAs(roles: string[]): void {
  made += 1;

  const user = auth.createUser({
    email: `routes-${made}-${Date.now()}@example.test`,
    name: "Routes Test",
    roles,
  });

  session.login(user.id);
}

/* Sends one request through the middleware and the router. */
async function send(raw: string, read: (raw: string) => URL = asElementsReads, method = "GET"): Promise<Outcome> {
  const outcome: Outcome = { status: 0, location: "", ran: "" };
  const router = new Router({ mount: false });

  router.use(gate);

  for (const route of ALL) {
    const handler = () => {
      outcome.ran = route.path;
      outcome.status = 200;
    };

    if (route.method) {
      router.route({ path: route.path, handler, method: route.method });
    } else {
      router.route({ path: route.path, handler });
    }
  }

  const request = {
    method,
    url: raw,
    originalUrl: raw,
    parsedUrl: read(raw),
    headers: {},
    params: {},
    path: {},
    query: {},
  } as unknown as Request;

  const sent = { writableEnded: false, headersSent: false, redirect };

  function redirect(url: string, status = 302): void {
    outcome.status = status;
    outcome.location = url;
    sent.writableEnded = true;
  }

  try {
    const matched = await router.handle(request, sent as unknown as Response);

    if (!matched && outcome.status === 0) {
      outcome.status = 404;
    }
  } catch (error) {
    outcome.status = (error as { statusCode?: number }).statusCode ?? 500;
  }

  return outcome;
}

/* Every way of writing an address of a page that is not public that a
   router or a proxy could read as that page. */
const CLOSED_FORMS = [
  "/b",
  "//b",
  "///b",
  "/./b",
  "/x/../b",
  "/b/",
  "//b/",
  "/b//",
  "/B",
  "//B",
  "/%2Fb",
  "/%2fb",
  "/%62",
  "/b%2Fdeals",
  "/b%2fdeals",
  "/b/%2e%2e/b/deals",
  "/pay/../b",
  "/pay/%2e%2e/b",
  "/pay/..%2Fb",
  "/b/deals",
  "//b/deals",
  "/.//b/deals",
  "/b/./deals",
  "/b/deals/",
  "/b/Deals",
  "/b/deals/1",
  "//b/users",
  "//b/books/journal",
  "//b/import",
  "/b;x",
  "/b?next=/",
  "//b?x=1",
  "/b#x",
  "/b%00",
  "/b%20",
  "/b/..",
  "/\\b",
  "\\b",
  "/\\/b",
  "/\tb",
  "http://localhost/b",
  "//localhost/b",
  "/account/twofactor",
  "//account/twofactor",
  "/account/twofactor/",
  "/Account/twofactor",
  "/dev/emails/reset",
  "//dev/emails/mention",
];

test("the middleware", () => {
  test("a person who is not signed in never reaches a page that is not public, however the address is written", async () => {
    for (const raw of CLOSED_FORMS) {
      for (const read of [asElementsReads, asWritten]) {
        const outcome = await send(raw, read);

        assert(
          outcome.ran === "" || PUBLIC.includes(outcome.ran),
          `${JSON.stringify(raw)} read by ${read.name} ran ${outcome.ran}`,
        );
      }
    }
  });

  test("signed out, each form of /b and of a sales page is sent to the sign-in page", async () => {
    const forms = [
      "/b",
      "//b",
      "///b",
      "/./b",
      "/x/../b",
      "/b/",
      "/B",
      "/%2Fb",
      "/b%2Fdeals",
      "/b/deals",
      "//b/deals",
      "/b/deals/",
      "//b/users",
      "/pay/%2e%2e/b",
      "/account/twofactor",
      "//dev/emails/reset",
    ];

    for (const raw of forms) {
      equal(await send(raw), { status: 302, location: "/signin", ran: "" }, raw);
    }
  });

  test("an address with a backslash is the home page to the middleware and to the router alike", async () => {
    // A URL reads "/\b" as "//b": the host b and the path "/". The router
    // matches that same path, so the page that runs is the public home page.
    equal(await send("/\\b"), { status: 200, location: "", ran: "/" });
  });

  test("a user with no role is refused every form of a page of the sales application", async () => {
    signInAs([]);

    for (const raw of CLOSED_FORMS) {
      for (const read of [asElementsReads, asWritten]) {
        const outcome = await send(raw, read);

        assert(
          outcome.ran === "" || !isBusiness(outcome.ran),
          `${JSON.stringify(raw)} read by ${read.name} ran ${outcome.ran}`,
        );
      }
    }

    equal(await send("/b"), { status: 403, location: "", ran: "" });
    equal(await send("//b/deals"), { status: 403, location: "", ran: "" });
    equal(await send("/b/"), { status: 403, location: "", ran: "" });
    equal(await send("/account/twofactor"), { status: 200, location: "", ran: "/account/twofactor" });
  });

  test("a person in sales reaches the sales application, and a POST is held to the same rule as a GET", async () => {
    equal((await send("/b/", asElementsReads, "POST")).location, "/signin");
    equal((await send("//b/deals", asElementsReads, "POST")).location, "/signin");

    signInAs(["sales"]);

    equal(await send("/b"), { status: 200, location: "", ran: "/b" });
    equal(await send("//b/deals"), { status: 200, location: "", ran: "/b/deals" });
    equal((await send("/b/", asElementsReads, "POST")).ran, "/b");
  });

  test("signing out is a POST, and a GET of /signout is a 404 that signs nobody out", async () => {
    signInAs([]);

    equal(await send("/signout"), { status: 404, location: "", ran: "" });
    equal(await send("/signout", asElementsReads, "HEAD"), { status: 404, location: "", ran: "" });
    equal(session.isLoggedIn(), true);
    equal(await send("/signout", asElementsReads, "POST"), { status: 200, location: "", ran: "/signout" });

    // The "Sign out" of a page is the button of a form that posts, and no page links to /signout.
    const page = new forbiddenPage().toHtml();

    assert(page.includes("<form class='sign-out' method='post' action='/signout'>"), "no sign-out form");
    assert(!/href=.\/signout/.test(page), "a link to /signout");
  });

  test("an address no route has is a 404, signed out and signed in, and is not public", async () => {
    const unknown = ["/nothing/here", "/b/nothing", "/b/deals/1/2", "/account", "/dev/emails", "/wp-login.php"];

    for (const raw of unknown) {
      equal(await send(raw), { status: 404, location: "", ran: "" }, raw);
      equal(await send(raw, asElementsReads, "POST"), { status: 404, location: "", ran: "" }, raw);
    }

    signInAs([]);

    for (const raw of unknown) {
      equal(await send(raw), { status: 404, location: "", ran: "" }, raw);
    }

    equal(isPublic("/pay"), false);
    equal(isPublic("/pay/a/b"), false);
    equal(isPublic("/signin/"), false);
    equal(isPublic("/SIGNIN"), false);
  });

  test("the public site, an invoice's link and the sign-in pages are open to anyone", async () => {
    equal((await send("/")).ran, "/");
    equal((await send("/pay/tok_abc")).ran, "/pay/:token");
    equal((await send("/email/unsubscribe/tok_abc")).ran, "/email/unsubscribe/:token");
    equal((await send("/email/hooks/sns", asElementsReads, "POST")).ran, "/email/hooks/*");
    equal((await send("/signin")).ran, "/signin");
    equal((await send("/signup")).ran, "/signup");
    equal((await send("/signin/continue")).ran, "/signin/continue");
    equal((await send("/signin/verify")).ran, "/signin/verify");
    equal((await send("/password/forgot")).ran, "/password/forgot");
    equal((await send("/password/reset/tok_abc")).ran, "/password/reset/:token");
  });
});
