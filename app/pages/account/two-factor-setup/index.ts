import { Request, Response } from "@elements/app";
import load from "@elements/auth-two-factor/pages/two-factor-setup";
import { shellFor } from "#app/shared/shell";
import { currentViewer } from "#app/shared/viewer";
import { requireSignedIn } from "#app/shared/guard";
import html from "./template";

/* Two-factor is for every signed-in person. A person in sales sees the page
   inside the sales application, and a user an admin has given no role yet
   sees it on the public site. */
export default function route(req: Request, res: Response) {
  requireSignedIn();

  return new html({
    shell: shellFor(req),
    viewer: currentViewer(),
    data: load(req, res),
  });
}
