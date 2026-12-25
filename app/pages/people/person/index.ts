import { Request, Response } from "@elements/app";
import { loadTimeline } from "@elements/crm-activities";
import load from "@elements/work-clients/pages/contact";
import { openChat } from "@elements/work-chat";
import { loadTaskList } from "@elements/work-tasks";
import { COMPANY, PERSON } from "#app/shared/links";
import { COMPANY_PAGES, TASK_PAGES } from "#app/shared/sales/words";
import { shellFor } from "#app/shared/shell";
import { requireSales } from "#app/shared/guard";
import html from "./template";

/*
 * One person. The companies package's page shows the person and the others
 * at their company, and this page puts the person's activity timeline in
 * the first of the page's two regions, and the tasks about the person and
 * their conversation in the second. An activity logged here can
 * also be about the person's company.
 */
export default function route(req: Request, res: Response) {
  requireSales();

  const data = load(req, res, COMPANY_PAGES);
  const subject = { kind: PERSON, id: data.contact.id };

  return new html({
    shell: shellFor(req),
    data,
    timeline: loadTimeline(subject),
    related: [{ kind: COMPANY, id: data.client.id, name: data.client.name }],
    tasks: loadTaskList(subject, data.client.id, TASK_PAGES),
    chat: openChat(subject),
  });
}
