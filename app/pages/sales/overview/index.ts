import { Request, Response } from "@elements/app";
import load from "@elements/metrics-sales/pages/overview";
import { metricsScope } from "#app/shared/sales/scope";
import { shellFor } from "#app/shared/shell";
import { isManager, requireSales } from "#app/shared/guard";
import html from "./template";

/* The link to the team's page is a manager's: the page refuses a rep. */
export default function route(req: Request, res: Response) {
  requireSales();

  return new html({
    shell: shellFor(req),
    data: load(req, res, metricsScope()),
    team: isManager() ? "/b/metrics/team" : null,
  });
}
