import type { LiveView, Request } from "@elements/app";
import type { Follower } from "@elements/work-chat/models";

/** What the frame of every page needs from the request. */
export interface Shell {
  /** Whether the sidebar is open: the reader's last choice, kept in a cookie. */
  sidebarOpen: boolean;

  /** The name of the signed-in person, or "" on a page with nobody signed in. */
  userName: string;

  /** True for a sales manager, who is shown the forecast, the invoices and the books. */
  manager?: boolean;

  /** True for an admin, who is also shown the pipelines, users and email links. */
  admin?: boolean;

  /**
   * The signed-in person's unread conversations, kept current, for the
   * count beside Inbox in the menu. Null on a page with nobody signed in.
   */
  unread?: LiveView<Follower> | null;
}

/**
 * The frame of a page for a request. The sidebar writes its state to the
 * sidebar_state cookie each time it is opened or collapsed, and the page is
 * rendered with that state, so the sidebar is the same on every page.
 */
export function shellOf(
  req: Request,
  userName: string = "",
  roles: string[] = [],
  unread: LiveView<Follower> | null = null,
): Shell {
  const cookies = String(req.headers.cookie ?? "");
  const found = /(?:^|; )sidebar_state=(true|false)/.exec(cookies);

  return {
    sidebarOpen: found?.[1] !== "false",
    userName,
    manager: roles.includes("manager"),
    admin: roles.includes("admin"),
    unread,
  };
}
