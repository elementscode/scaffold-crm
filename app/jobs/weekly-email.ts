import { Job, getAppUrl } from "@elements/app";
import type { EmailBody } from "@elements/app";
import * as email from "@elements/email";
import { MessageKind } from "@elements/email/models";
import type { SendResult } from "@elements/email/models";
import { today } from "@elements/metrics-sales";
import { weekStart } from "@elements/work-tasks/models";
import WeeklyManagerEmail from "#app/emails/weekly-manager";
import WeeklyRepEmail from "#app/emails/weekly-rep";
import { team } from "#app/shared/people";
import type { TeamMember } from "#app/shared/people";
import {
  countText,
  isClearWeek,
  managerSubject,
  managerWeekOf,
  rangeText,
  repSubject,
  weekOf,
} from "#app/shared/sales/week";

/*
 * The weekly email. Every Monday at 8:00 on the server's clock, index.ts
 * schedules ScheduleWeeklyEmailsJob, which schedules one SendWeeklyEmailJob
 * for each person of the sales team. A rep gets their week, and a manager
 * gets what the team won last week and the quarter's forecast. A manager
 * who also owns deals gets the manager's email only.
 *
 * Nobody asked for this email by doing something in the app, so the email
 * package sends it as marketing mail of the topic "weekly": it carries an
 * unsubscribe link, and a person who used the link is sent none. A rep
 * with an empty week is still sent a short email that says so.
 *
 * The email is counted as of the Monday the week starts on, and is keyed
 * on that Monday and the person, so a job that runs twice, or runs late
 * after a failure, sends the same email once.
 */

/** The topic a person unsubscribes from to stop the weekly email. */
export const WEEKLY_TOPIC = "weekly";

/** An email ready to send: its subject, its body and its unsubscribe link. */
export interface WeeklyEmail {
  subject: string;
  body: EmailBody;
  unsubscribeUrl: string;
}

/** The key of one person's email for one week. */
export function weeklyKey(weekStartsOn: string, userId: string): string {
  return `weekly:${weekStartsOn}:${userId}`;
}

/**
 * The weekly email of one person for the week that starts on a Monday. The
 * preview routes in app/dev/emails.ts draw the same email.
 *
 * @server
 */
export function weeklyEmail(member: TeamMember, weekStartsOn: string): WeeklyEmail {
  const base = getAppUrl();
  const token = email.signToken({ address: member.email, topic: WEEKLY_TOPIC });
  const unsubscribeUrl = `${base}/email/unsubscribe/${token}`;
  const layout = email.layoutData(unsubscribeUrl);

  if (member.manager) {
    const week = managerWeekOf(weekStartsOn, base);

    return {
      subject: managerSubject(week),
      unsubscribeUrl,
      body: new WeeklyManagerEmail({
        layout,
        data: {
          name: member.name,
          range: rangeText(week.lastWeekStartsOn, week.lastWeekEndsOn),
          week,
          wonCount: countText(week.won.length, "deal", "deals"),
          url: `${base}/b/forecast`,
        },
      }),
    };
  }

  const week = weekOf(member.id, weekStartsOn, base);

  return {
    subject: repSubject(week),
    unsubscribeUrl,
    body: new WeeklyRepEmail({
      layout,
      data: {
        name: member.name,
        range: rangeText(week.weekStartsOn, week.weekEndsOn),
        week,
        clear: isClearWeek(week),
        url: `${base}/b`,
      },
    }),
  };
}

/**
 * Sends one person their email for a week, or returns null for a person
 * who is no longer on the sales team. A second call for the same person
 * and week sends nothing.
 *
 * @server
 */
export function sendWeeklyEmail(userId: string, weekStartsOn: string): SendResult | null {
  const member = team().find((each) => each.id === userId);

  if (!member) {
    return null;
  }

  const message = weeklyEmail(member, weekStartsOn);

  return email.send({
    to: member.email,
    subject: message.subject,
    body: message.body,
    kind: MessageKind.Marketing,
    topic: WEEKLY_TOPIC,
    unsubscribeUrl: message.unsubscribeUrl,
    userId: member.id,
    idempotencyKey: weeklyKey(weekStartsOn, member.id),
  });
}

export interface SendWeeklyEmailJobFields {
  userId: string;

  /** The Monday the week starts on, "2026-12-21". */
  weekStartsOn: string;
}

/** Sends one person their weekly email. */
export class SendWeeklyEmailJob extends Job<SendWeeklyEmailJobFields> {
  static maxAttempts = 5;

  run() {
    sendWeeklyEmail(this.fields.userId, this.fields.weekStartsOn);
  }
}

/** Schedules the weekly email of every person of the sales team, for the week today is in. */
export class ScheduleWeeklyEmailsJob extends Job {
  run() {
    const weekStartsOn = weekStart(today());

    for (const member of team()) {
      new SendWeeklyEmailJob({ userId: member.id, weekStartsOn }).schedule();
    }
  }
}
