import { formatDate, formatMonth } from "@elements/crm-deals/models";
import { firstDayOf, lastDayOf, monthOf } from "@elements/metrics-sales";
import type { Day, OpenDeal } from "@elements/metrics-sales/models";
import * as workChat from "@elements/work-chat";
import { DEAL, dealHref } from "#app/shared/links";
import { openDeals } from "#app/shared/sales/facts";
import type { TaskLine } from "#app/shared/sales/tasks";
import { closingOf, ownedBy, quarterStatementOf, quietOf, tasksDueOf } from "#app/shared/sales/week";
import type { DealLine, QuarterStatement } from "#app/shared/sales/week";

/*
 * What the Today page lists for one person on one day. Every list is read
 * with a package's own function: the tasks from the tasks package, the
 * deals and the quarter from the facts the Forecast page is counted from,
 * and the unread counts from the chat package. Nothing is stored here.
 */

/** A deal's conversation with something the person has not read. */
export interface ConversationLine {
  id: string;
  href: string;

  /** The deal's name. */
  name: string;
  unread: number;
  unreadMentions: number;
}

export interface TodayData {
  day: Day;

  /** "Dec 24, 2026". */
  dayName: string;

  /** True for a sales manager, whose lists of deals are the whole team's. */
  manager: boolean;

  /** The person's open tasks due on the day or before it, the earliest first. */
  tasks: TaskLine[];

  /** "December 2026", the month of the day. */
  month: string;

  /** The open deals expected to close in the month: the person's own, or everyone's for a manager. */
  closing: DealLine[];

  /** The person's own open deals with no activity in 14 days, the longest first. */
  quiet: DealLine[];

  /** Everything the person has not read, over every conversation they follow. */
  unread: number;
  unreadMentions: number;

  /** The open deals whose conversation has something unread, the most mentions first. */
  conversations: ConversationLine[];

  /**
   * The unread messages on records that are not open deals, such as a
   * company or a closed deal. The inbox lists those.
   */
  unreadElsewhere: number;

  /** The team's quarter, for a manager. Null for a rep. */
  quarter: QuarterStatement | null;
}

/* The conversations of open deals with something the person has not read. */
function unreadConversations(userId: string, open: OpenDeal[]): ConversationLine[] {
  const names = new Map(open.map((deal) => [deal.id, deal.name]));
  const counts = workChat.unreadCounts(userId, open.map((deal) => ({ kind: DEAL, id: deal.id })));

  return counts
    .filter((count) => count.unread > 0 || count.unreadMentions > 0)
    .map((count) => {
      return {
        id: count.id,
        href: dealHref(count.id),
        name: names.get(count.id) ?? "",
        unread: count.unread,
        unreadMentions: count.unreadMentions,
      };
    })
    .sort((a, b) => b.unreadMentions - a.unreadMentions || b.unread - a.unread || a.name.localeCompare(b.name));
}

/**
 * The Today page of one person on a day. A rep sees their own deals, and a
 * manager sees the team's deals closing this month and the team's quarter.
 *
 * @server
 */
export function todayData(userId: string, day: Day, manager: boolean): TodayData {
  const open = openDeals();
  const mine = ownedBy(open, userId);
  const month = monthOf(day);
  const total = workChat.unreadTotal(userId);
  const conversations = unreadConversations(userId, open);
  const listed = conversations.reduce((sum, each) => sum + each.unread, 0);

  return {
    day,
    dayName: formatDate(day),
    manager,
    tasks: tasksDueOf(userId, day, day),
    month: formatMonth(month),
    closing: closingOf(manager ? open : mine, firstDayOf(month), lastDayOf(month), day),
    quiet: quietOf(mine, day),
    unread: total.unread,
    unreadMentions: total.unreadMentions,
    conversations,
    unreadElsewhere: Math.max(0, total.unread - listed),
    quarter: manager ? quarterStatementOf(day, open) : null,
  };
}
