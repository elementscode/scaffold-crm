import { Request, Response, test, equal, assert } from "@elements/app";
import { DEMO_PASSWORD, DEMO_USERS } from "#app/demo/users";
import { shownDemoUsers } from "./demo";
import signInPage from "./index";

/*
 * The demo card of the sign-in page. It is drawn on a development machine
 * with the demo on and nowhere else: a deploy machine draws no demo name,
 * no demo email and no demo password.
 */

/* Runs a call as a deploy machine, which Elements marks in the environment. */
async function onDeployMachine(call: () => Promise<void> | void): Promise<void> {
  const before = process.env.ELEMENTS_DEPLOY_MACHINE;

  process.env.ELEMENTS_DEPLOY_MACHINE = "1";

  try {
    await call();
  } finally {
    if (before === undefined) {
      delete process.env.ELEMENTS_DEPLOY_MACHINE;
    } else {
      process.env.ELEMENTS_DEPLOY_MACHINE = before;
    }
  }
}

/* The sign-in page as the route renders it for a person who is not signed in. */
function signInHtml(): string {
  const request = { params: {}, query: {}, headers: {} } as unknown as Request;
  const page = signInPage(request, {} as Response) as unknown as { toHtml(): string };

  return page.toHtml();
}

/* True when a page holds anything of the demo: the card, a demo user or the demo password. */
function showsDemo(page: string): boolean {
  const words = ["Or try the demo", DEMO_PASSWORD, ...DEMO_USERS.flatMap((demo) => [demo.name, demo.email])];

  return words.some((word) => page.includes(word));
}

test("the demo card", () => {
  test("lists the demo users on a development machine with the demo on, and nobody with it off", () => {
    equal(shownDemoUsers(true), DEMO_USERS);
    equal(shownDemoUsers(false), []);
  });

  test("lists nobody on a deploy machine, whatever DEMO says", async () => {
    await onDeployMachine(() => {
      equal(shownDemoUsers(true), []);
      equal(shownDemoUsers(false), []);
      equal(shownDemoUsers(), []);
    });
  });

  test("the sign-in page of a deploy machine holds no demo name, email or password", async () => {
    await onDeployMachine(() => {
      const page = signInHtml();

      assert(page.includes("Sign In"), "not the sign-in page");
      equal(showsDemo(page), false);
    });
  });
});
