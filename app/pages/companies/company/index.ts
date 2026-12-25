import { Request, Response } from "@elements/app";
import { loadTimeline } from "@elements/crm-activities";
import load from "@elements/work-clients/pages/client";
import { openChat } from "@elements/work-chat";
import { loadTaskList } from "@elements/work-tasks";
import { COMPANY } from "#app/shared/links";
import { COMPANY_PAGES, TASK_PAGES } from "#app/shared/sales/words";
import { shellFor } from "#app/shared/shell";
import { requireSales } from "#app/shared/guard";
import html from "./template";

/*
 * One company. The companies package's page shows the company, its people
 * and the cards the app's sections hook gives it (the company's deals and
 * invoices, in app/shared/sales/companies.ts). This page puts the
 * company's activity timeline in the first of the page's two regions, and
 * the tasks about the company and its conversation in the second.
 */
export default function route(req: Request, res: Response) {
  requireSales();

  const data = load(req, res, COMPANY_PAGES);
  const subject = { kind: COMPANY, id: data.client.id };

  return new html({
    shell: shellFor(req),
    data,
    timeline: loadTimeline(subject),
    tasks: loadTaskList(subject, data.client.id, TASK_PAGES),
    chat: openChat(subject),
  });
}
