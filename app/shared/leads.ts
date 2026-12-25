import { FieldErrors, ValidationError, isEmailAddress } from "@elements/app";
import { recordActivity } from "@elements/crm-activities";
import { ActivityKind } from "@elements/crm-activities/models";
import { recordDeal } from "@elements/crm-deals";
import { DealSource } from "@elements/crm-deals/models";
import { createLead } from "@elements/work-clients";
import type { Lead, LeadMatch } from "@elements/work-clients/models";
import { COMPANY, DEAL, PERSON } from "./links";
import { team } from "./people";

/** What a visitor types in the "Talk to sales" form of the public site. */
export interface LeadInput {
  name: string;

  /** The person's email at work. */
  email: string;
  company: string;

  /** Optional: "" when the person gave none. */
  phone: string;
  message: string;
}

/** What submitLead answers. It never says which rows it wrote. */
export interface LeadResult {
  ok: true;
}

/** The most characters each field takes. */
export const LEAD_LIMITS = {
  name: 120,
  email: 200,
  company: 160,
  phone: 40,
  message: 2000,
};

/* The most characters an email address has. */
const MAILBOX_MAX = 254;

/* One character an address cannot hold: a space of any kind, a control
   character, or one of the marks that join or wrap addresses in a list. */
const NOT_IN_A_MAILBOX = /[\s\u0000-\u001f\u007f-\u009f,;<>]/;

/**
 * True for text that is one mailbox: a name, one @ and a domain with a dot
 * inside it, 254 characters at most, with no space, control character,
 * comma, semicolon or angle bracket, so the text is never two addresses or
 * an address with a display name. Whether the address exists is found out
 * by writing to it. The length is checked first, and the one expression
 * tests a single character at a time. Elements' own isEmailAddress, the
 * rule email() sends by, must also accept it.
 */
export function isMailbox(text: string): boolean {
  if (text.length === 0 || text.length > MAILBOX_MAX || NOT_IN_A_MAILBOX.test(text)) {
    return false;
  }

  if (!isEmailAddress(text)) {
    return false;
  }

  const at = text.indexOf("@");

  if (at <= 0 || at !== text.lastIndexOf("@")) {
    return false;
  }

  const domain = text.slice(at + 1);
  const dot = domain.indexOf(".");

  return dot > 0 && !domain.endsWith(".") && !domain.includes("..");
}

/* A field as text without the spaces around it. A call from outside the
   form can send anything, so a value that is not text is "". */
function typed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** A lead with every field trimmed. */
export function cleanLead(input: LeadInput): LeadInput {
  return {
    name: typed(input.name),
    email: typed(input.email),
    company: typed(input.company),
    phone: typed(input.phone),
    message: typed(input.message),
  };
}

/**
 * The messages for a lead, by the field each is about. A lead that can be
 * saved has none. The fields are trimmed before they are checked.
 */
export function checkLead(input: LeadInput): FieldErrors<LeadInput> {
  const lead = cleanLead(input);
  const errors: FieldErrors<LeadInput> = {};

  if (lead.name === "") {
    errors.name = ["Enter your name."];
  } else if (lead.name.length > LEAD_LIMITS.name) {
    errors.name = [`A name is ${LEAD_LIMITS.name} characters at most.`];
  }

  if (lead.email === "") {
    errors.email = ["Enter your work email."];
  } else if (lead.email.length > LEAD_LIMITS.email) {
    errors.email = [`An email is ${LEAD_LIMITS.email} characters at most.`];
  } else if (!isMailbox(lead.email)) {
    errors.email = ["Enter an email like name@company.com."];
  }

  if (lead.company === "") {
    errors.company = ["Enter your company's name."];
  } else if (lead.company.length > LEAD_LIMITS.company) {
    errors.company = [`A company name is ${LEAD_LIMITS.company} characters at most.`];
  }

  if (lead.phone.length > LEAD_LIMITS.phone) {
    errors.phone = [`A phone number is ${LEAD_LIMITS.phone} characters at most.`];
  }

  if (lead.message === "") {
    errors.message = ["Say what you need."];
  } else if (lead.message.length > LEAD_LIMITS.message) {
    errors.message = [`A message is ${LEAD_LIMITS.message} characters at most.`];
  }

  return errors;
}

/* The person a note from the website is logged by: the first sales manager,
   or null when the team has none. */
function noteAuthorId(): string | null {
  const manager = team().find((member) => member.manager);

  return manager ? manager.id : null;
}

/**
 * The line a lead's note ends with when the companies package found a
 * stored company the lead may belong to: "Possible match: Dana Whitlock at
 * Harbor Foods." for a person with the lead's email, and "Possible match:
 * Harbor Foods." for a company with the lead's company name. Null with no
 * match.
 */
export function matchLine(match: LeadMatch | null): string | null {
  if (match === null) {
    return null;
  }

  return match.contact === null
    ? `Possible match: ${match.client.name}.`
    : `Possible match: ${match.contact.name} at ${match.client.name}.`;
}

/**
 * The companies package's onLead hook, which runs inside the transaction
 * that adds the lead's company and person: the lead becomes an open deal
 * with no owner and the source Website, in the first stage of the first
 * pipeline, and its message a note on the timeline of the deal, the company
 * and the person. Every lead is a company of its own with its own person,
 * so a form sent twice is two leads, each with its deal.
 *
 * The form writes nothing onto a stored company, a customer or a lead.
 * createLead names a lead whose company name or email a stored company
 * already has with the person's email after the company's name, and gives
 * that stored company here as lead.match. The deal and the note are the new
 * lead's, and the note's last line names the match, so a person in sales
 * reads it and decides whether the two are one. Nothing is written to the
 * matched company, its people, its deals or its timeline.
 *
 * @server
 */
export function leadReceived(lead: Lead): void {
  const deal = recordDeal({
    name: `${lead.client.name}: website inquiry`,
    companyId: lead.client.id,
    contactId: lead.contact.id,
    ownerUserId: null,
    source: DealSource.Website,
  });

  const authorId = noteAuthorId();
  const body = [lead.note, matchLine(lead.match)].filter((part) => part !== null).join("\n\n");

  if (authorId === null || body === "") {
    return;
  }

  recordActivity({
    kind: ActivityKind.Note,
    loggedByUserId: authorId,
    subject: "Website inquiry",
    body,
    subjects: [
      { kind: DEAL, id: deal.id },
      { kind: COMPANY, id: lead.client.id },
      { kind: PERSON, id: lead.contact.id },
    ],
  });
}

/**
 * Takes the "Talk to sales" form of the public site, from anyone. A lead
 * that is wrong is refused with a ValidationError that has a message for
 * each wrong field. A good one is given to createLead of the companies
 * package, which adds the company with the lifecycle "lead" and the person
 * and then calls leadReceived above. It always adds a company and a person
 * and changes no stored one. A phone number is kept at the end of the note.
 * The answer is the same whatever was stored.
 *
 * @rpc
 */
export function submitLead(input: LeadInput): LeadResult {
  const lead = cleanLead(input);
  const errors = checkLead(lead);

  if (Object.keys(errors).length > 0) {
    throw new ValidationError(errors);
  }

  createLead({
    company: lead.company,
    name: lead.name,
    email: lead.email,
    note: lead.phone === "" ? lead.message : `${lead.message}\n\nPhone: ${lead.phone}`,
  });

  return { ok: true };
}
