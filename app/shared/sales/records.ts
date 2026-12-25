import * as crmDeals from "@elements/crm-deals";
import { companies, peopleByIds } from "#app/shared/directory";
import { COMPANY, DEAL, PERSON } from "#app/shared/links";

/*
 * The names of the records a timeline or a conversation is about. The
 * activities package and the chat package store a record's kind and id and
 * ask the app what to call it.
 */

/** A record by its kind and id. */
export interface RecordRef {
  kind: string;
  id: string;
}

/** A record with its name. */
export interface NamedRecord extends RecordRef {
  name: string;
}

/* The ids of the records of one kind. */
function idsOf(records: RecordRef[], kind: string): string[] {
  return records.filter((record) => record.kind === kind).map((record) => record.id);
}

/* The name of a deal, or null for a deal that is gone. */
function dealName(id: string): string | null {
  try {
    return crmDeals.findDeal(id).name;
  } catch {
    return null;
  }
}

/**
 * The name of each record the app knows. A record that is gone is left out,
 * and the package then shows its kind.
 *
 * @server
 */
export function namesOf(records: RecordRef[]): NamedRecord[] {
  const named: NamedRecord[] = [];

  for (const id of idsOf(records, DEAL)) {
    const name = dealName(id);

    if (name !== null) {
      named.push({ kind: DEAL, id, name });
    }
  }

  for (const company of companies({ ids: idsOf(records, COMPANY) })) {
    named.push({ kind: COMPANY, id: company.id, name: company.name });
  }

  for (const person of peopleByIds(idsOf(records, PERSON))) {
    named.push({ kind: PERSON, id: person.id, name: person.name });
  }

  return named;
}

/**
 * The record a next step is about, of the records its activity names: the
 * deal, or with no deal the person, or with neither the company. Null for
 * an activity that names none of the three.
 *
 * @server
 */
export function recordOf(records: RecordRef[]): RecordRef | null {
  for (const kind of [DEAL, PERSON, COMPANY]) {
    const found = records.find((record) => record.kind === kind);

    if (found) {
      return { kind: found.kind, id: found.id };
    }
  }

  return null;
}

/**
 * The company a record belongs to: a deal's company, a person's company, or
 * the company itself. Null for a record with none.
 *
 * @server
 */
export function companyIdOf(record: RecordRef): string | null {
  switch (record.kind) {
    case COMPANY:
      return record.id;

    case DEAL:
      try {
        return crmDeals.findDeal(record.id).companyId;
      } catch {
        return null;
      }

    case PERSON:
      return peopleByIds([record.id])[0]?.companyId ?? null;

    default:
      return null;
  }
}
