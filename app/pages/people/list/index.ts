import { Request, Response } from "@elements/app";
import load from "@elements/work-clients/pages/contacts";
import { COMPANY_PAGES } from "#app/shared/sales/words";
import { shellFor } from "#app/shared/shell";
import { isManager, requireSales } from "#app/shared/guard";
import html from "./template";

/* A rep's page starts on the people of the companies they own, and the
   owner filter shows everyone's. A manager's starts on everyone's. */
export default function route(req: Request, res: Response) {
  requireSales();

  return new html({
    shell: shellFor(req),
    data: load(req, res, isManager() ? COMPANY_PAGES : { ...COMPANY_PAGES, defaultOwner: "me" }),
  });
}
