import * as auth from "@elements/auth";
import { isSales } from "./routes";

/** What a page of the public site knows about the person looking at it. */
export interface Viewer {
  signedIn: boolean;

  /** True for a person who works in sales, who gets a link to the sales application. */
  sales: boolean;

  /** The person's name, or their email when they gave no name. "" when nobody is signed in. */
  name: string;
}

/** The viewer of a page nobody is signed in to. */
export const NOBODY: Viewer = { signedIn: false, sales: false, name: "" };

/**
 * The person looking at a page of the public site.
 *
 * @server
 */
export function currentViewer(): Viewer {
  const user = auth.currentUser();

  if (!user) {
    return NOBODY;
  }

  return { signedIn: true, sales: isSales(user.roles), name: user.name || user.email };
}
