import { ValidationError, db, equal, test, throws } from "@elements/app";
import * as auth from "@elements/auth";
import { recordActivity } from "@elements/crm-activities";
import { ActivityKind } from "@elements/crm-activities/models";
import { recordDeal } from "@elements/crm-deals";
import type { LeadMatch } from "@elements/work-clients/models";
import { recordTask } from "@elements/work-tasks";
import { LEAD_LIMITS, LeadInput, checkLead, isMailbox, matchLine, submitLead } from "./leads";
import { COMPANY, DEAL, PERSON } from "./links";
import { team } from "./people";

/* A company no seed row has, so the rows a test counts are the ones it made. */
const COMPANY_NAME = "Lead Test Cold Storage 7f3a";

/** A lead that can be saved. */
function lead(changes: Partial<LeadInput> = {}): LeadInput {
  return {
    name: "Ines Marek",
    email: "ines.marek@leadtest.example",
    company: COMPANY_NAME,
    phone: "(614) 555-0142",
    message: "We need a walk-in freezer for a new kitchen.",
    ...changes,
  };
}

/** Adds a sales manager, so the team has one whatever the database holds. @server */
function addManager(): void {
  auth.createUser({
    email: "lead-test-manager@example.com",
    name: "Lead Test Manager",
    roles: ["sales", "manager"],
  });
}

interface CompanyRow {
  id: string;
  name: string;
  defaultRateCents: number;
}

/** The companies with the test's name, without regard to case. @server */
function companies(): CompanyRow[] {
  return db.query<CompanyRow>`
    select
      id,
      name,
      defaultRateCents
    from workClients.clients
    where lower(name) = lower(${COMPANY_NAME})
  `.all();
}

interface PersonRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  isPrimary: boolean;
}

/** The people at a company, oldest first. @server */
function people(companyId: string): PersonRow[] {
  return db.query<PersonRow>`
    select
      id,
      name,
      email,
      phone,
      isPrimary
    from workClients.contacts
    where clientId = ${companyId}
    order by
      createdAt,
      id
  `.all();
}

interface DealRow {
  id: string;
  name: string;
  status: string;
  source: string | null;
  ownerUserId: string | null;
  contactId: string | null;
  stagePosition: number;
}

/** The deals of a company, oldest first, each with the position of its stage. @server */
function deals(companyId: string): DealRow[] {
  return db.query<DealRow>`
    select
      d.id,
      d.name,
      d.status,
      d.source,
      d.ownerUserId,
      d.contactId,
      (
        select count(*)::int
        from crmDeals.stages earlier
        where
          earlier.pipelineId = s.pipelineId
          and earlier.archivedAt is null
          and earlier.position < s.position
      ) as stagePosition
    from crmDeals.deals d
    join crmDeals.stages s on s.id = d.stageId
    where d.companyId = ${companyId}
    order by
      d.createdAt,
      d.id
  `.all();
}

interface NoteRow {
  id: string;
  kind: string;
  subject: string;
  body: string | null;
  loggedByUserId: string;
  about: string[];
}

/** The activities about a deal, each with every record it is about as "kind:id". @server */
function notes(dealId: string): NoteRow[] {
  return db.query<NoteRow>`
    select
      a.id,
      a.kind,
      a.subject,
      a.body,
      a.loggedByUserId,
      array(
        select every.subjectKind || ':' || every.subjectId
        from crmActivities.activitySubjects every
        where every.activityId = a.id
        order by 1
      ) as about
    from crmActivities.activities a
    join crmActivities.activitySubjects about on about.activityId = a.id
    where
      about.subjectKind = ${DEAL}
      and about.subjectId = ${dealId}
  `.all();
}

/* A customer no seed row has, and the email of the person there. */
const CUSTOMER_NAME = "Lead Test Customer Foods 7f3a";
const CUSTOMER_CONTACT_EMAIL = "dana.whitlock@leadtestcustomer.example";

/**
 * A customer the business already has, written by the server: the company
 * with an owner, a person, a deal, a note on its timeline and a task.
 * Returns the ids of the company and the person.
 *
 * @server
 */
function existingCustomer(): { id: string; contactId: string } {
  const owner = auth.createUser({ email: "lead-test-rep@example.com", name: "Lead Test Rep", roles: ["sales"] });

  const company = db.query<{ id: string }>`
    insert into workClients.clients (
      name,
      billingEmail,
      defaultRateCents,
      lifecycle,
      ownerUserId,
      note
    ) values (
      ${CUSTOMER_NAME},
      'ap@leadtestcustomer.example',
      0,
      'customer',
      ${owner.id}::uuid,
      'A customer since 2024.'
    )
    returning id
  `.firstOrThrow();

  const contact = db.query<{ id: string }>`
    insert into workClients.contacts (
      clientId,
      name,
      email,
      isPrimary
    ) values (
      ${company.id},
      'Dana Whitlock',
      ${CUSTOMER_CONTACT_EMAIL},
      true
    )
    returning id
  `.firstOrThrow();

  const deal = recordDeal({
    name: "Lead test customer deal",
    amountCents: 900000,
    ownerUserId: owner.id,
    companyId: company.id,
    contactId: contact.id,
  });

  recordActivity({
    kind: ActivityKind.Note,
    loggedByUserId: owner.id,
    subject: "Renewal call",
    body: "They renew in March.",
    subjects: [
      { kind: DEAL, id: deal.id },
      { kind: COMPANY, id: company.id },
      { kind: PERSON, id: contact.id },
    ],
  });

  recordTask({ clientId: company.id, subject: { kind: DEAL, id: deal.id }, title: "Send the renewal", billable: false });

  return { id: company.id, contactId: contact.id };
}

/**
 * Every row of a company as text: the company, its people, its deals, each
 * deal's history, every activity about the company, its people or its deals,
 * its tasks and the conversations on them. Two readings are equal when
 * nothing was written.
 *
 * @server
 */
function everythingOf(companyId: string): string {
  const read = db.query<{ rows: string }>`
    select coalesce(json_agg(found.line order by found.line)::text, '[]') as rows
    from (
      select 'company ' || row_to_json(c)::text as line
      from workClients.clients c
      where c.id = ${companyId}

      union all

      select 'person ' || row_to_json(p)::text
      from workClients.contacts p
      where p.clientId = ${companyId}

      union all

      select 'deal ' || row_to_json(d)::text
      from crmDeals.deals d
      where d.companyId = ${companyId}

      union all

      select 'change ' || row_to_json(h)::text
      from crmDeals.dealChanges h
      join crmDeals.deals d on d.id = h.dealId
      where d.companyId = ${companyId}

      union all

      select 'activity ' || row_to_json(s)::text || row_to_json(a)::text
      from crmActivities.activitySubjects s
      join crmActivities.activities a on a.id = s.activityId
      where
        s.subjectId = ${companyId}::uuid
        or s.subjectId in (select p.id from workClients.contacts p where p.clientId = ${companyId}::uuid)
        or s.subjectId in (select d.id from crmDeals.deals d where d.companyId = ${companyId}::uuid)

      union all

      select 'task ' || row_to_json(t)::text
      from workTasks.tasks t
      where t.clientId = ${companyId}
    ) found
  `.firstOrThrow().rows;

  // The counts, so a reading of nothing is not equal to another reading of nothing.
  equal(read.includes("company "), true);
  equal(read.includes("person "), true);
  equal(read.includes("deal "), true);
  equal(read.includes("activity "), true);
  equal(read.includes("task "), true);

  return read;
}

interface LeadRow {
  id: string;
  name: string;
  lifecycle: string;
  ownerUserId: string | null;
}

/** The companies with exactly a name, without regard to case. @server */
function leadsNamedLike(name: string): LeadRow[] {
  return db.query<LeadRow>`
    select
      id,
      name,
      lifecycle,
      ownerUserId
    from workClients.clients
    where lower(name) = lower(${name})
  `.all();
}

/** The messages submitLead refuses a lead with, by field. @server */
function refusal(input: LeadInput): Record<string, string[] | undefined> {
  const thrown = throws(() => submitLead(input));

  equal(thrown instanceof ValidationError, true);

  return (thrown as ValidationError).errors ?? {};
}

test("a lead from the website", () => {
  test("a valid lead has no message", () => {
    equal(checkLead(lead()), {});
    equal(checkLead(lead({ phone: "" })), {});
    equal(checkLead(lead({ name: "  Ines Marek  ", email: " ines.marek@leadtest.example " })), {});
  });

  test("each empty field has its message", () => {
    const empty = { name: "", email: "", company: "", phone: "", message: "" };

    equal(checkLead(empty), {
      name: ["Enter your name."],
      email: ["Enter your work email."],
      company: ["Enter your company's name."],
      message: ["Say what you need."],
    });
    equal(checkLead(lead({ name: "   " })), { name: ["Enter your name."] });
  });

  test("an email needs an @ and a domain", () => {
    const message = { email: ["Enter an email like name@company.com."] };

    equal(checkLead(lead({ email: "ines" })), message);
    equal(checkLead(lead({ email: "ines@leadtest" })), message);
    equal(checkLead(lead({ email: "ines marek@leadtest.example" })), message);
  });

  test("an email is one mailbox, never two addresses or an address with a name", () => {
    const message = { email: ["Enter an email like name@company.com."] };

    const refused = [
      "a@x.test, b@evil.test",
      "a@x.test,b@evil.test",
      "a@x.test;b@evil.test",
      "a,b@x.test",
      "Ines <ines@leadtest.example>",
      "<ines@leadtest.example>",
      "ines@leadtest.example\nbcc: b@evil.test",
      "ines@leadtest.example\r\nBcc: b@evil.test",
      "ines\t@leadtest.example",
      "ines@leadtest.example\u0000",
      "ines@lead\u00a0test.example",
      "ines@@leadtest.example",
      "ines@b@leadtest.example",
      "@leadtest.example",
      "ines@.example",
      "ines@leadtest.",
      "ines@leadtest..example",
    ];

    for (const email of refused) {
      equal(isMailbox(email), false, JSON.stringify(email));
      equal(checkLead(lead({ email })), message, JSON.stringify(email));
    }

    equal(isMailbox("ines.marek+sales@leadtest.example"), true);

    // 254 characters is an address, and 255 is not.
    equal(isMailbox(`${"e".repeat(244)}@x.example`), true);
    equal(isMailbox(`${"e".repeat(245)}@x.example`), false);
    equal(isMailbox(""), false);

    // A long run of dots and letters is answered at once: nothing here backtracks.
    equal(isMailbox(`a@${"a.".repeat(120)}`), false);
  });

  test("each field has a length it stops at", () => {
    equal(checkLead(lead({ name: "n".repeat(LEAD_LIMITS.name) })), {});
    equal(checkLead(lead({ message: "m".repeat(LEAD_LIMITS.message) })), {});

    equal(checkLead(lead({ name: "n".repeat(LEAD_LIMITS.name + 1) })), {
      name: ["A name is 120 characters at most."],
    });
    equal(checkLead(lead({ email: `${"e".repeat(LEAD_LIMITS.email)}@leadtest.example` })), {
      email: ["An email is 200 characters at most."],
    });
    equal(checkLead(lead({ company: "c".repeat(LEAD_LIMITS.company + 1) })), {
      company: ["A company name is 160 characters at most."],
    });
    equal(checkLead(lead({ phone: "5".repeat(LEAD_LIMITS.phone + 1) })), {
      phone: ["A phone number is 40 characters at most."],
    });
    equal(checkLead(lead({ message: "m".repeat(LEAD_LIMITS.message + 1) })), {
      message: ["A message is 2000 characters at most."],
    });
  });

  test("a valid lead makes the company, the person and an open deal nobody owns", () => {
    equal(submitLead(lead()), { ok: true });

    const made = companies();

    equal(made.length, 1);
    equal(made[0].name, COMPANY_NAME);
    equal(Number(made[0].defaultRateCents), 0);

    const persons = people(made[0].id);

    equal(persons.length, 1);
    equal(persons[0].name, "Ines Marek");
    equal(persons[0].email, "ines.marek@leadtest.example");
    equal(persons[0].isPrimary, true);

    const opened = deals(made[0].id);

    equal(opened.length, 1);
    equal(opened[0].name, `${COMPANY_NAME}: website inquiry`);
    equal(opened[0].status, "open");
    equal(opened[0].source, "website");
    equal(opened[0].ownerUserId, null);
    equal(opened[0].contactId, persons[0].id);
    equal(opened[0].stagePosition, 0);
  });

  test("the message is a note on the deal, the company and the person", () => {
    addManager();
    submitLead(lead());

    const company = companies()[0];
    const person = people(company.id)[0];
    const deal = deals(company.id)[0];
    const written = notes(deal.id);

    equal(written.length, 1);
    equal(written[0].kind, "note");
    equal(written[0].subject, "Website inquiry");
    equal(written[0].body, "We need a walk-in freezer for a new kitchen.\n\nPhone: (614) 555-0142");
    equal(written[0].loggedByUserId, team().find((member) => member.manager)?.id);
    equal(
      written[0].about,
      [`${COMPANY}:${company.id}`, `${DEAL}:${deal.id}`, `${PERSON}:${person.id}`].sort(),
    );
  });

  test("a form sent twice makes two leads, each with its own person and deal", () => {
    submitLead(lead());
    submitLead(lead({ company: COMPANY_NAME.toUpperCase(), email: "Ines.Marek@LeadTest.example" }));

    // The first lead is as it was: one person and one deal.
    const made = companies();

    equal(made.length, 1);
    equal(made[0].name, COMPANY_NAME);
    equal(people(made[0].id).length, 1);
    equal(deals(made[0].id).length, 1);

    // The second is a company of its own, named with the email it was sent with.
    const second = leadsNamedLike(`${COMPANY_NAME.toUpperCase()} (Ines.Marek@LeadTest.example)`);

    equal(second.length, 1);
    equal(second[0].lifecycle, "lead");

    const persons = people(second[0].id);
    const opened = deals(second[0].id);

    equal(persons.map((person) => person.isPrimary), [true]);
    equal(opened.map((deal) => deal.contactId), [persons[0].id]);
    equal(opened.map((deal) => deal.name), [`${second[0].name}: website inquiry`]);
  });

  test("a second person from a lead's company is a lead of their own, and the first lead keeps its one person", () => {
    submitLead(lead());
    submitLead(lead({ name: "Tomas Reyes", email: "tomas.reyes@leadtest.example", phone: "" }));

    equal(people(companies()[0].id).map((person) => person.name), ["Ines Marek"]);

    const second = leadsNamedLike(`${COMPANY_NAME} (tomas.reyes@leadtest.example)`);

    equal(second.length, 1);

    const persons = people(second[0].id);

    equal(persons.map((person) => person.name), ["Tomas Reyes"]);
    equal(persons.map((person) => person.isPrimary), [true]);
    equal(persons[0].phone, null);
  });

  test("a stranger who sends a lead's exact name or a lead's contact's email changes nothing of the lead, and is a new lead with the match in its note", () => {
    addManager();
    submitLead(lead());

    const stored = companies()[0];

    // The stored lead gets a conversation's worth of rows, so a reading of it has every kind.
    recordTask({
      clientId: stored.id,
      subject: { kind: DEAL, id: deals(stored.id)[0].id },
      title: "Call Ines back",
      billable: false,
    });

    const before = everythingOf(stored.id);

    // Its exact name, from another address.
    equal(submitLead(lead({ name: "A Stranger", email: "stranger@elsewhere.example" })), { ok: true });
    equal(everythingOf(stored.id), before);

    const byName = leadsNamedLike(`${COMPANY_NAME} (stranger@elsewhere.example)`);

    equal(byName.length, 1);
    equal(byName[0].lifecycle, "lead");
    equal(byName[0].ownerUserId, null);
    equal(people(byName[0].id).map((person) => person.name), ["A Stranger"]);

    const nameNotes = notes(deals(byName[0].id)[0].id);

    equal(nameNotes.length, 1);
    equal(nameNotes[0].body?.endsWith(`\n\nPossible match: ${COMPANY_NAME}.`), true);
    equal(nameNotes[0].about.some((about) => about.endsWith(stored.id)), false);

    // Its contact's email, under another company name.
    const sent = lead({ name: "Someone Else", company: "Lead Test Another Name 7f3a", email: "INES.MAREK@leadtest.example" });

    equal(submitLead(sent), { ok: true });
    equal(everythingOf(stored.id), before);

    const byEmail = leadsNamedLike("Lead Test Another Name 7f3a (INES.MAREK@leadtest.example)");

    equal(byEmail.length, 1);
    equal(byEmail[0].lifecycle, "lead");
    equal(people(byEmail[0].id).map((person) => person.name), ["Someone Else"]);

    const emailNotes = notes(deals(byEmail[0].id)[0].id);

    equal(emailNotes.length, 1);
    equal(emailNotes[0].body?.endsWith(`\n\nPossible match: Ines Marek at ${COMPANY_NAME}.`), true);
    equal(emailNotes[0].about.some((about) => about.endsWith(stored.id)), false);

    // The lead it matched is still one company with one person and one deal.
    equal(companies().length, 1);
    equal(people(stored.id).length, 1);
    equal(deals(stored.id).length, 1);
  });

  test("a stranger who sends a customer's exact name changes nothing of the customer, and is a new lead with the match in its note", () => {
    addManager();

    const customer = existingCustomer();
    const before = everythingOf(customer.id);
    const answer = submitLead(lead({ company: CUSTOMER_NAME.toUpperCase(), email: "stranger@elsewhere.example" }));

    equal(answer, { ok: true });
    equal(everythingOf(customer.id), before);

    // The lead is a company of its own, named with the stranger's email.
    const made = leadsNamedLike(`${CUSTOMER_NAME.toUpperCase()} (stranger@elsewhere.example)`);

    equal(made.length, 1);
    equal(made[0].lifecycle, "lead");
    equal(made[0].ownerUserId, null);
    equal(people(made[0].id).map((person) => person.email), ["stranger@elsewhere.example"]);

    const opened = deals(made[0].id);

    equal(opened.length, 1);
    equal(opened[0].ownerUserId, null);
    equal(opened[0].status, "open");

    // What a person in sales reads on the new lead's deal.
    const written = notes(opened[0].id);

    equal(written.length, 1);
    equal(
      written[0].body,
      `We need a walk-in freezer for a new kitchen.\n\nPhone: (614) 555-0142\n\nPossible match: ${CUSTOMER_NAME}.`,
    );
    equal(written[0].about.some((about) => about.endsWith(customer.id)), false);
  });

  test("a stranger who sends a customer's contact's email changes nothing of the customer, and is a new lead with the match in its note", () => {
    addManager();

    const customer = existingCustomer();
    const before = everythingOf(customer.id);

    const answer = submitLead(lead({
      name: "Someone Else",
      company: "Lead Test Another Name 7f3a",
      email: CUSTOMER_CONTACT_EMAIL.toUpperCase(),
    }));

    equal(answer, { ok: true });
    equal(everythingOf(customer.id), before);

    // The lead is named with the email it was sent with, as on any match.
    const made = leadsNamedLike(`Lead Test Another Name 7f3a (${CUSTOMER_CONTACT_EMAIL.toUpperCase()})`);

    equal(made.length, 1);
    equal(made[0].lifecycle, "lead");
    equal(people(made[0].id).map((person) => person.name), ["Someone Else"]);

    const opened = deals(made[0].id);

    equal(opened.length, 1);
    equal(opened[0].contactId === customer.contactId, false);

    const written = notes(opened[0].id);

    equal(written.length, 1);
    equal(written[0].body?.endsWith(`\n\nPossible match: Dana Whitlock at ${CUSTOMER_NAME}.`), true);
    equal(written[0].about.some((about) => about.endsWith(customer.id) || about.endsWith(customer.contactId)), false);
  });

  test("a stranger who sends both a customer's name and its contact's email changes nothing of the customer", () => {
    addManager();

    const customer = existingCustomer();
    const before = everythingOf(customer.id);

    equal(submitLead(lead({ company: CUSTOMER_NAME, email: CUSTOMER_CONTACT_EMAIL })), { ok: true });
    equal(submitLead(lead({ company: CUSTOMER_NAME, email: CUSTOMER_CONTACT_EMAIL })), { ok: true });
    equal(everythingOf(customer.id), before);
  });

  test("the form answers the same for a new company, a known lead and a customer", () => {
    existingCustomer();

    const answers = [
      submitLead(lead()),
      submitLead(lead()),
      submitLead(lead({ company: CUSTOMER_NAME })),
      submitLead(lead({ email: CUSTOMER_CONTACT_EMAIL })),
    ];

    equal(answers.map((answer) => JSON.stringify(answer)), Array(4).fill('{"ok":true}'));
  });

  test("the line of a match names the company, and the person when the email matched", () => {
    equal(matchLine(null), null);
    equal(matchLine({ client: { name: "Harbor Foods" }, contact: null } as LeadMatch), "Possible match: Harbor Foods.");
    equal(
      matchLine({ client: { name: "Harbor Foods" }, contact: { name: "Dana Whitlock" } } as LeadMatch),
      "Possible match: Dana Whitlock at Harbor Foods.",
    );
  });

  test("a lead with a wrong field is refused with its message and writes nothing", () => {
    equal(refusal(lead({ name: "" })), { name: ["Enter your name."] });
    equal(refusal(lead({ email: "ines" })), { email: ["Enter an email like name@company.com."] });
    equal(refusal(lead({ company: "" })), { company: ["Enter your company's name."] });
    equal(refusal(lead({ phone: "5".repeat(41) })), {
      phone: ["A phone number is 40 characters at most."],
    });
    equal(refusal(lead({ message: "" })), { message: ["Say what you need."] });
    equal(companies(), []);
  });
});
