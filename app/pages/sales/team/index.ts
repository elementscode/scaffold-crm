import { Request, Response } from "@elements/app";
import load from "@elements/metrics-sales/pages/team";
import { metricsScope } from "#app/shared/sales/scope";
import { shellFor } from "#app/shared/shell";
import { requireManager } from "#app/shared/guard";
import html from "./template";

/* The team by owner is for a manager: a rep's numbers are their own, on the
   Sales and Forecast pages. */
export default function route(req: Request, res: Response) {
  requireManager();

  return new html({
    shell: shellFor(req),
    data: load(req, res, metricsScope()),
  });
}
