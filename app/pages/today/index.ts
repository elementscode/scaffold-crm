import { Request, Response } from "@elements/app";
import * as auth from "@elements/auth";
import { today } from "@elements/metrics-sales";
import { isManager, requireSales } from "#app/shared/guard";
import { shellFor } from "#app/shared/shell";
import html from "./template";
import { todayData } from "./today";

/* The first page a person sees after signing in: what needs them today. */
export default function route(req: Request, res: Response) {
  requireSales();

  const user = auth.requireUser();

  return new html({
    shell: shellFor(req),
    data: todayData(user.id, today(), isManager()),
  });
}
