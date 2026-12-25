import * as auth from "@elements/auth";
import { hasEveryRole } from "@elements/auth/models";
import { MANAGER, SALES } from "./access";

/** A person of the sales team as the packages ask for one. */
export interface Person {
  id: string;
  name: string;
}

/** A person of the sales team with the address their email goes to. */
export interface TeamMember extends Person {
  email: string;
  manager: boolean;
}

/**
 * The sales team: every user with the sales role who is not disabled, in
 * name order. A deal, a task and a mention can name only these people.
 *
 * @server
 */
export function team(): TeamMember[] {
  return auth
    .listUsers()
    .filter((user) => user.disabledAt === null && hasEveryRole(user.roles, SALES))
    .map((user) => {
      return {
        id: user.id,
        name: user.name || user.email,
        email: user.email,
        manager: hasEveryRole(user.roles, MANAGER),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The sales team as `{ id, name }`, the form every package's users hook takes. @server */
export function salesPeople(): Person[] {
  return team().map((member) => ({ id: member.id, name: member.name }));
}

/** The id of the signed-in user, or null for nobody. @server */
export function currentUserId(): string | null {
  return auth.currentUser()?.id ?? null;
}

/** The name of a user for a line that says who did something, or "" for a user who is gone. @server */
export function userName(userId: string | null): string {
  if (userId === null) {
    return "";
  }

  const user = auth.findUser(userId);

  return user ? user.name || user.email : "";
}
