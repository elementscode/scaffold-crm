import { db, test, equal, throws } from "@elements/app";
import * as auth from "@elements/auth";
import { canSignUp, signUp } from "@elements/auth-password";
import config from "#config";
import { isPublic } from "#app/shared/routes";

/*
 * The owner's account, on a database with no user, which is what a deploy
 * starts with: the demo users are rows of a development migration. Each
 * test removes them first, and the test's changes are undone when it ends.
 *
 * Sign-up is closed. The one account the page takes is the owner's, from
 * the link /signup#setup=<OWNER_SETUP_SECRET>, whose value the form sends
 * as `setup`.
 */

const SETUP = config.authPassword.ownerSetupSecret;

const OWNER = { email: "owner@example.com", name: "Owner Person", password: "a long enough password" };
const STRANGER = { email: "stranger@example.com", name: "Stranger Person", password: "another long password" };

const OWNER_ROLES = ["admin", "manager", "sales"];

function users(): number {
  return db.query<{ users: number }>`select count(*)::int as users from auth.users`.firstOrThrow().users;
}

/* The status of the error a call throws. A call that returns fails the test. */
function statusOf(call: () => unknown): number | undefined {
  return (throws(call) as Error & { statusCode?: number }).statusCode;
}

test("sign up", () => {
  test("the page is open to a person who is not signed in", () => {
    equal(isPublic("/signup"), true);
  });

  test("the setup secret is set, and is not an empty text", () => {
    equal(typeof SETUP, "string");
    equal(SETUP.trim().length > 0, true);
  });

  test("a stranger who is first on an empty database is refused, and no account is made", () => {
    db.query`delete from auth.users`;

    equal(users(), 0);
    equal(canSignUp(), false);
    equal(statusOf(() => signUp(STRANGER)), 403);
    equal(statusOf(() => signUp({ ...STRANGER, setup: "" })), 403);
    equal(statusOf(() => signUp({ ...STRANGER, setup: "a guess" })), 403);
    equal(statusOf(() => signUp({ ...STRANGER, setup: `${SETUP} ` })), 403);
    equal(users(), 0);
  });

  test("with the setup secret, the first account is created and is the owner", () => {
    db.query`delete from auth.users`;

    equal(canSignUp(SETUP), true);

    const owner = signUp({ ...OWNER, setup: SETUP });

    equal(users(), 1);
    equal([...auth.findUser(owner.id)!.roles].sort(), OWNER_ROLES);
  });

  test("the person with the setup secret is the owner also after a user with no role exists", () => {
    db.query`delete from auth.users`;

    const stranger = auth.createUser({ email: STRANGER.email, name: STRANGER.name, roles: [] });
    const owner = signUp({ ...OWNER, setup: SETUP });

    equal(users(), 2);
    equal([...auth.findUser(owner.id)!.roles].sort(), OWNER_ROLES);
    equal(auth.findUser(stranger.id)!.roles, []);
  });

  test("after the owner's account, sign-up is closed and the setup secret adds nobody", () => {
    db.query`delete from auth.users`;
    signUp({ ...OWNER, setup: SETUP });

    equal(canSignUp(), false);
    equal(canSignUp(SETUP), false);
    equal(statusOf(() => signUp(STRANGER)), 403);
    equal(statusOf(() => signUp({ ...STRANGER, setup: SETUP })), 403);
    equal(users(), 1);
    equal(auth.listUsers().map((user) => user.email), [OWNER.email]);
  });
});
