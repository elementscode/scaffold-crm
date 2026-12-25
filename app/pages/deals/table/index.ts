import { Request, Response } from "@elements/app";
import load from "@elements/crm-deals/pages/deals";
import { isManager, requireSales } from "#app/shared/guard";
import { currentUserId } from "#app/shared/people";
import { shellFor } from "#app/shared/shell";
import html from "./template";

/* A rep's page starts on their own deals, and the owner filter shows a
   teammate's. A manager's starts on everyone's. */
export default function route(req: Request, res: Response) {
  requireSales();

  return new html({
    shell: shellFor(req),
    data: load(req, res, isManager() ? {} : { defaultOwner: currentUserId() ?? undefined }),
  });
}
