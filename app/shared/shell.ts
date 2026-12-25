import type { Request } from "@elements/app";
import * as auth from "@elements/auth";
import { watchUnread } from "@elements/work-chat";
import { isSales } from "./routes";
import { Shell, shellOf } from "./site";

/**
 * The frame of a page for a request, with the name of the signed-in person,
 * the roles that decide which links the sidebar shows, and the person's
 * unread conversations for the count beside Inbox.
 *
 * @server
 */
export function shellFor(req: Request): Shell {
  const user = auth.currentUser();

  if (!user) {
    return shellOf(req);
  }

  return shellOf(req, user.name || user.email, user.roles, isSales(user.roles) ? watchUnread() : null);
}
