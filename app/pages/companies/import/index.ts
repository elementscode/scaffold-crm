import { Request, Response } from "@elements/app";
import load from "@elements/work-clients/pages/import";
import { COMPANY_PAGES } from "#app/shared/sales/words";
import { shellFor } from "#app/shared/shell";
import { requireSales } from "#app/shared/guard";
import html from "./template";

export default function route(req: Request, res: Response) {
  requireSales();

  return new html({
    shell: shellFor(req),
    data: load(req, res, COMPANY_PAGES),
  });
}
