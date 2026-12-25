import { Request, Response, redirect } from "@elements/app";
import * as auth from "@elements/auth";
import { landingFor } from "#app/shared/routes";

/*
 * Where every sign in ends. The sign-in, reset and two-factor pages are
 * given this route as the page that follows a sign in, and this route sends
 * the person on to their home page: the sales application for a person in
 * sales, and the public site for a user with no role yet.
 */
export default function route(req: Request, res: Response) {
  const user = auth.currentUser();

  if (!user) {
    redirect("/signin");

    return;
  }

  redirect(landingFor(user.roles));
}
