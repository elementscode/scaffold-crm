import { Request, Response, redirect } from "@elements/app";
import load from "@elements/auth-password/pages/sign-in";
import { shellFor } from "#app/shared/shell";
import { shownDemoUsers } from "./demo";
import html from "./template";

export default function route(req: Request, res: Response) {
  const data = load(req, res);

  // A person who is already signed in goes on to where a sign in ends.
  if (data.signedIn) {
    redirect("/signin/continue");

    return;
  }

  // The chart of accounts, the demo users and the demo company are rows the
  // migrations in app/migrations insert, so this route only renders. The
  // demo card is drawn on a development machine only.
  return new html({
    shell: shellFor(req),
    data,
    demoUsers: shownDemoUsers(),
  });
}
