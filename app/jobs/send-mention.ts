import { Job, getAppUrl } from "@elements/app";
import * as auth from "@elements/auth";
import * as email from "@elements/email";
import { MessageKind } from "@elements/email/models";
import type { Mention } from "@elements/work-chat/models";
import MentionEmail from "#app/emails/mention";
import { recordHref } from "#app/shared/links";
import { userName } from "#app/shared/people";
import { namesOf } from "#app/shared/sales/records";

/**
 * Emails a person that a message mentioned them. The chat package's
 * onMention hook runs inside the transaction that stores the message, and
 * setup/packages.ts schedules this job there, so the email goes out only
 * after the message is saved. It is keyed on the message and the person, so
 * a second run of the job sends nothing.
 */
export class SendMentionJob extends Job<Mention> {
  static maxAttempts = 5;

  run() {
    const mention = this.fields;
    const reader = auth.findUser(mention.mentionedUserId);

    if (!reader || reader.disabledAt !== null) {
      return;
    }

    const by = userName(mention.byUserId) || "Someone";
    const record = namesOf([mention.subject])[0]?.name ?? "a record";
    const path = recordHref(mention.subject.kind, mention.subject.id) ?? "/b/inbox";

    email.send({
      to: reader.email,
      subject: `${by} mentioned you on ${record}`,
      body: new MentionEmail({
        layout: email.layoutData(),
        data: { by, record, text: mention.text, url: `${getAppUrl()}${path}` },
      }),
      kind: MessageKind.Transactional,
      userId: reader.id,
      idempotencyKey: `mention:${mention.messageId}:${mention.mentionedUserId}`,
    });
  }
}
