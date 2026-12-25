import config from "#config";
import { formatDate, formatShortDay } from "@elements/crm-deals/models";
import { daysBetween, forecastOf, quarterOf, quarterStartOf } from "@elements/metrics-sales";
import type { Day, OpenDeal } from "@elements/metrics-sales/models";
import * as workTasks from "@elements/work-tasks";
import { addDays, weekStart } from "@elements/work-tasks/models";
import { dealHref } from "#app/shared/links";
import { salesPeople } from "#app/shared/people";
import { closedDeals, openDeals } from "#app/shared/sales/facts";
import { taskLine } from "#app/shared/sales/tasks";
import type { TaskLine } from "#app/shared/sales/tasks";

/*
 * What a person's week holds, counted on a day: the deals closing, the
 * deals nobody has logged anything on for two weeks, the tasks due, what
 * the team won and the quarter's forecast. The Today page and the weekly
 * email both read these functions, and every figure comes from the same
 * facts the Forecast page is counted from (app/shared/sales/facts.ts).
 *
 * Each function is given the day, so a test fixes it. base goes before the
 * address of every link: "" on a page, and the app's own address in an
 * email, which is read outside the app.
 */

/** A deal has gone quiet when nothing was logged on it for this many days. */
export const QUIET_DAYS = 14;

/** An open deal as a list draws it. */
export interface DealLine {
  id: string;
  href: string;
  name: string;
  amountCents: number;

  /** "$48,000". */
  amount: string;
  stage: string;

  /** The expected close day, "2026-12-28", or null for none. */
  closeOn: Day | null;

  /** "Dec 28, 2026", or "" for a deal with no expected close day. */
  close: string;

  /** The owner's name, or "" for a deal nobody owns. */
  owner: string;

  /** The days since the latest activity on the deal, or since it was created when it has none. */
  idleDays: number;

  /** "No activity in 21 days". */
  idle: string;
}

/** A deal that was won, as a list draws it. */
export interface WonLine {
  id: string;
  href: string;
  name: string;
  owner: string;
  amountCents: number;
  amount: string;

  /** "Dec 16, 2026". */
  closed: string;
}

/**
 * The team's quarter as a statement of three lines:
 *
 *   forecastCents = wonCents + weightedCents
 *
 * wonCents is what was won in the quarter up to the day. weightedCents is
 * the open deals expected to close in the quarter, each at its amount times
 * its stage's chance to win.
 */
export interface QuarterStatement {
  /** "Q4 2026". */
  quarter: string;
  wonCents: number;
  weightedCents: number;
  forecastCents: number;

  /** The three amounts as they are printed, all with cents when one of them has cents. */
  won: string;
  weighted: string;
  forecast: string;
}

/** A rep's week: Monday to Sunday of the week a day is in. */
export interface RepWeek {
  weekStartsOn: Day;
  weekEndsOn: Day;

  /** The person's open deals expected to close in the week, the soonest first. */
  closing: DealLine[];

  /** The person's open deals with no activity in QUIET_DAYS days, the longest first. */
  quiet: DealLine[];

  /** The person's open tasks due in the week or before it, the earliest first. */
  tasks: TaskLine[];
}

/** A manager's week: what the team won in the week before, and the quarter. */
export interface ManagerWeek {
  weekStartsOn: Day;

  /** The Monday and the Sunday of the week before. */
  lastWeekStartsOn: Day;
  lastWeekEndsOn: Day;

  /** The deals won in the week before, the largest first. */
  won: WonLine[];
  wonCents: number;

  /** "$96,000". */
  wonTotal: string;
  quarter: QuarterStatement;
}

/** Whole cents as money: "$48,000", or "$1,234.50" with cents true. */
export function moneyText(cents: number, withCents: boolean = cents % 100 !== 0): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: config.crmDeals.currency,
    minimumFractionDigits: withCents ? 2 : 0,
    maximumFractionDigits: withCents ? 2 : 0,
  }).format(cents / 100);
}

/* The name of each person of the sales team by id. */
function teamNames(): Map<string, string> {
  return new Map(salesPeople().map((person) => [person.id, person.name]));
}

/** "1 deal" for 1, and "3 deals" for 3. */
export function countText(count: number, one: string, many: string): string {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

function dealLine(deal: OpenDeal, asOf: Day, names: Map<string, string>, base: string): DealLine {
  const idleDays = daysBetween(deal.lastActivityOn ?? deal.createdOn, asOf);

  return {
    id: deal.id,
    href: `${base}${dealHref(deal.id)}`,
    name: deal.name,
    amountCents: deal.amountCents,
    amount: moneyText(deal.amountCents),
    stage: deal.stageName,
    closeOn: deal.expectedCloseOn,
    close: deal.expectedCloseOn === null ? "" : formatDate(deal.expectedCloseOn),
    owner: names.get(deal.ownerId ?? "") ?? "",
    idleDays,
    idle: `No activity in ${countText(idleDays, "day", "days")}`,
  };
}

/** The open deals of one owner. */
export function ownedBy(open: OpenDeal[], userId: string): OpenDeal[] {
  return open.filter((deal) => deal.ownerId === userId);
}

/**
 * The deals of a list expected to close from fromDay to toDay, both
 * counted, the soonest first.
 *
 * @server
 */
export function closingOf(open: OpenDeal[], fromDay: Day, toDay: Day, asOf: Day, base: string = ""): DealLine[] {
  const names = teamNames();

  return open
    .filter((deal) => deal.expectedCloseOn !== null && deal.expectedCloseOn >= fromDay && deal.expectedCloseOn <= toDay)
    .map((deal) => dealLine(deal, asOf, names, base))
    .sort((a, b) => (a.closeOn ?? "").localeCompare(b.closeOn ?? "") || a.name.localeCompare(b.name));
}

/**
 * The deals of a list that have gone quiet on a day: the latest activity
 * on the deal, or the day it was created when it has none, is QUIET_DAYS
 * days ago or more. The longest quiet comes first.
 *
 * @server
 */
export function quietOf(open: OpenDeal[], asOf: Day, base: string = ""): DealLine[] {
  const names = teamNames();

  return open
    .map((deal) => dealLine(deal, asOf, names, base))
    .filter((line) => line.idleDays >= QUIET_DAYS)
    .sort((a, b) => b.idleDays - a.idleDays || a.name.localeCompare(b.name));
}

/**
 * A person's open tasks due on a day or before it, the earliest first.
 * asOf is the day a task is late on.
 *
 * @server
 */
export function tasksDueOf(userId: string, dueBy: Day, asOf: Day, base: string = ""): TaskLine[] {
  return workTasks
    .listTasks({ assigneeUserId: userId, open: true, dueBy })
    .sort((a, b) => (a.dueOn ?? "").localeCompare(b.dueOn ?? "") || a.title.localeCompare(b.title))
    .map((task) => {
      const line = taskLine(task, asOf);

      return { ...line, href: `${base}${line.href}` };
    });
}

/**
 * The team's quarter on a day, from the forecast the Forecast page prints:
 * the sum of the quarter the day is in.
 *
 * @server
 */
export function quarterStatementOf(asOf: Day, open: OpenDeal[] | null = null): QuarterStatement {
  const facts = { open: open ?? openDeals(), closed: closedDeals(quarterStartOf(asOf), asOf) };
  const total = forecastOf(facts, asOf, 1).quarters[0].total;
  const quarter = quarterOf(asOf);
  const withCents = [total.wonCents, total.weightedCents, total.forecastCents].some((cents) => cents % 100 !== 0);

  return {
    quarter: `${quarter.slice(5)} ${quarter.slice(0, 4)}`,
    wonCents: total.wonCents,
    weightedCents: total.weightedCents,
    forecastCents: total.forecastCents,
    won: moneyText(total.wonCents, withCents),
    weighted: moneyText(total.weightedCents, withCents),
    forecast: moneyText(total.forecastCents, withCents),
  };
}

/**
 * A rep's week on a day: their deals closing from the Monday to the Sunday
 * of the day's week, their deals gone quiet, and their tasks due by the
 * Sunday.
 *
 * @server
 */
export function weekOf(userId: string, asOf: Day, base: string = ""): RepWeek {
  const weekStartsOn = weekStart(asOf);
  const weekEndsOn = addDays(weekStartsOn, 6);
  const mine = ownedBy(openDeals(), userId);

  return {
    weekStartsOn,
    weekEndsOn,
    closing: closingOf(mine, weekStartsOn, weekEndsOn, asOf, base),
    quiet: quietOf(mine, asOf, base),
    tasks: tasksDueOf(userId, weekEndsOn, asOf, base),
  };
}

/**
 * A manager's week on a day: the deals the team won from the Monday to the
 * Sunday before the day's week, with their owners and their sum, and the
 * quarter's statement.
 *
 * @server
 */
export function managerWeekOf(asOf: Day, base: string = ""): ManagerWeek {
  const weekStartsOn = weekStart(asOf);
  const lastWeekStartsOn = addDays(weekStartsOn, -7);
  const lastWeekEndsOn = addDays(weekStartsOn, -1);
  const names = teamNames();

  const won = closedDeals(lastWeekStartsOn, lastWeekEndsOn)
    .filter((deal) => deal.won)
    .sort((a, b) => b.amountCents - a.amountCents || a.name.localeCompare(b.name))
    .map((deal) => {
      return {
        id: deal.id,
        href: `${base}${dealHref(deal.id)}`,
        name: deal.name,
        owner: names.get(deal.ownerId ?? "") ?? "",
        amountCents: deal.amountCents,
        amount: moneyText(deal.amountCents),
        closed: formatDate(deal.closedOn),
      };
    });

  const wonCents = won.reduce((sum, deal) => sum + deal.amountCents, 0);

  return {
    weekStartsOn,
    lastWeekStartsOn,
    lastWeekEndsOn,
    won,
    wonCents,
    wonTotal: moneyText(wonCents),
    quarter: quarterStatementOf(asOf),
  };
}

/** A run of days for a person to read: "Dec 21 to Dec 27". */
export function rangeText(fromDay: Day, toDay: Day): string {
  return `${formatShortDay(fromDay, fromDay)} to ${formatShortDay(toDay, fromDay)}`;
}

/** True for a week with no deal closing, none gone quiet and no task due. */
export function isClearWeek(week: RepWeek): boolean {
  return week.closing.length === 0 && week.quiet.length === 0 && week.tasks.length === 0;
}

/** The subject of a rep's email: "Your week: 3 deals closing, 1 deal gone quiet, 2 tasks due". */
export function repSubject(week: RepWeek): string {
  const parts: string[] = [];

  if (week.closing.length > 0) {
    parts.push(`${countText(week.closing.length, "deal", "deals")} closing`);
  }

  if (week.quiet.length > 0) {
    parts.push(`${countText(week.quiet.length, "deal", "deals")} gone quiet`);
  }

  if (week.tasks.length > 0) {
    parts.push(`${countText(week.tasks.length, "task", "tasks")} due`);
  }

  return parts.length === 0 ? "Your week: nothing due" : `Your week: ${parts.join(", ")}`;
}

/** The subject of a manager's email: "Last week: $96,000 won. Q4 2026 forecast: $410,000". */
export function managerSubject(week: ManagerWeek): string {
  return `Last week: ${week.wonTotal} won. ${week.quarter.quarter} forecast: ${week.quarter.forecast}`;
}
