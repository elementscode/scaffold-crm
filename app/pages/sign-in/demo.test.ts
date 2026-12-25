import { Request, Response, test, equal, assert, env, isDeployMachine } from "@elements/app";
import * as auth from "@elements/auth";
import config from "#config";
import { DEMO_PASSWORD, DEMO_USERS } from "#app/demo/users";
import { shownDemoUsers } from "./demo";
import signInPage from "./index";

/*
 * The demo card of the sign-in page. It is drawn on a development machine
 * with the demo on and nowhere else: a deploy machine draws no demo name,
 * no demo email and no demo password.
 *
 * The tests run on a development machine and, in every deploy, on the
 * deploy machine. Each test of one kind of machine runs its calls as that
 * machine, so it checks the same thing in both places. The last two tests
 * take the machine and the database as they are.
 */

/*
 * Runs a call as a deploy machine or as a development machine. Elements
 * marks a deploy machine in the environment, and isDeployMachine reads the
 * mark on each call.
 */
async function onMachine(deploy: boolean, call: () => Promise<void> | void): Promise<void> {
  const before = process.env.ELEMENTS_DEPLOY_MACHINE;

  if (deploy) {
    process.env.ELEMENTS_DEPLOY_MACHINE = "1";
  } else {
    delete process.env.ELEMENTS_DEPLOY_MACHINE;
  }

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

/* True when a page holds the card with every demo user's name and email. */
function showsEveryDemoUser(page: string): boolean {
  const words = ["Or try the demo", ...DEMO_USERS.flatMap((demo) => [demo.name, demo.email])];

  return words.every((word) => page.includes(word));
}

test("the demo card", () => {
  test("lists the demo users on a development machine with the demo on, and nobody with it off", async () => {
    await onMachine(false, () => {
      equal(shownDemoUsers(true), DEMO_USERS);
      equal(shownDemoUsers(false), []);
    });
  });

  test("lists nobody on a deploy machine, whatever DEMO says", async () => {
    await onMachine(true, () => {
      equal(shownDemoUsers(true), []);
      equal(shownDemoUsers(false), []);
      equal(shownDemoUsers(), []);
    });
  });

  test("the sign-in page of a development machine draws the card when the demo is on", async () => {
    await onMachine(false, () => {
      const page = signInHtml();

      assert(page.includes("Sign In"), "not the sign-in page");
      equal(showsEveryDemoUser(page), config.demo.enabled);
      equal(showsDemo(page), config.demo.enabled);
    });
  });

  test("the sign-in page of a deploy machine holds no demo name, email or password", async () => {
    await onMachine(true, () => {
      const page = signInHtml();

      assert(page.includes("Sign In"), "not the sign-in page");
      equal(showsDemo(page), false);
    });
  });

  test("the machine the tests run on lists the demo users when it is a development machine, and nobody when it is a deploy machine", () => {
    equal(shownDemoUsers(true), isDeployMachine() ? [] : DEMO_USERS);
    equal(shownDemoUsers(false), []);
  });

  /*
   * The demo migration applies in the development environment only. A
   * development machine keeps one database for every environment it runs,
   * so under another environment there the rows are in it when development
   * was built first and absent otherwise: all six or none, since the
   * migration is one transaction. A deploy machine's database is its own.
   */
  test("the demo users are rows with their roles in development, a deploy machine has none, and a development machine has all or none", () => {
    const development = env() === "development";
    const deploy = isDeployMachine();
    let found = 0;

    for (const demo of DEMO_USERS) {
      const user = auth.findUserByEmail(demo.email);

      if (!development && deploy) {
        equal(user, undefined, demo.email);

        continue;
      }

      if (!development && user === undefined) {
        continue;
      }

      found += 1;
      equal(user?.name, demo.name, demo.email);
      equal(user?.roles, [...demo.roles].sort(), demo.email);
    }

    if (!development) {
      assert(found === 0 || found === DEMO_USERS.length, `${found} of ${DEMO_USERS.length} demo users`);
    }
  });
});
