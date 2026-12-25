import { formatDate, isPastDue } from "@elements/work-tasks/models";
import type { TaskWithTotals } from "@elements/work-tasks/models";
import { taskHref } from "#app/shared/links";
import { userName } from "#app/shared/people";

/** A task as a short list draws it: on Today and in the weekly email. */
export interface TaskLine {
  id: string;
  href: string;
  title: string;

  /** "Dec 14, 2026", or "" for a task with no due day. */
  due: string;

  /** True for an open task whose due day has passed. */
  late: boolean;

  /** The name of the person it is assigned to, or "". */
  who: string;
}

/** A task of the tasks package as a line. today is the server's day, "2026-12-14". @server */
export function taskLine(task: TaskWithTotals, today: string): TaskLine {
  return {
    id: task.id,
    href: taskHref(task.id),
    title: task.title,
    due: task.dueOn === null ? "" : formatDate(task.dueOn),
    late: isPastDue(task, today),
    who: userName(task.assigneeUserId),
  };
}
