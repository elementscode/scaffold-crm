import { Request, Response, redirect } from "@elements/app";
import load from "@elements/auth-password/pages/sign-up";
import { shellFor } from "#app/shared/shell";
import html from "./template";

/*
 * The sign-up page of the password package. Sign-up is closed in
 * config.jsoc, so the page takes one account, the owner's, from the link
 * /signup#setup=<OWNER_SETUP_SECRET>: that account gets the roles
 * config.jsoc lists as firstUserRoles. The browser reads the value after
 * the # and sends it with the form, so no request's address holds it. On
 * every other visit, and once an owner exists, the page says sign-up is
 * closed.
 */
export default function route(req: Request, res: Response) {
  const data = load(req, res);

  // A person who is already signed in goes on to where a sign in ends.
  if (data.signedIn) {
    redirect("/signin/continue");

    return;
  }

  return new html({
    shell: shellFor(req),
    data,
  });
}
