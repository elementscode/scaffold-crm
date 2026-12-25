import { Request, Response } from "@elements/app";
import load from "@elements/accounting-ledger/pages/books-check";
import { shellFor } from "#app/shared/shell";
import { requireSales } from "#app/shared/guard";
import html from "./template";

export default function route(req: Request, res: Response) {
  requireSales();

  return new html({
    shell: shellFor(req),
    data: load(req, res),
  });
}
