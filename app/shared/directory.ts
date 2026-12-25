import * as workClients from "@elements/work-clients";
import type { Client } from "@elements/work-clients/models";

/*
 * The directory the other packages ask about: the companies and the people
 * of @elements/work-clients, as the names and ids a deal, a timeline and a
 * conversation show. A company is a client of that package and a person is
 * one of a client's contacts. Each question is one query of that package.
 */

/** A company or a person as a package's hook takes one. */
export interface Entry {
  id: string;
  name: string;
}

/** A person with the company they work at. */
export interface PersonEntry extends Entry {
  companyId: string;
}

/** A question a package asks about the directory: some ids, or what a person typed. */
export interface DirectoryQuestion {
  ids?: string[];
  search?: string;
  companyId?: string | null;
}

/** The company with an id, or null when no company has it. @server */
export function findCompany(id: string): Client | null {
  try {
    return workClients.findClient(id);
  } catch {
    return null;
  }
}

/**
 * The companies a package asked for: the ones with the ids, or the first
 * twenty whose name holds what a person typed.
 *
 * @server
 */
export function companies(question: DirectoryQuestion): Entry[] {
  const found = question.ids
    ? workClients.clientsByIds(question.ids)
    : workClients.searchClients(question.search ?? "");

  return found.map((company) => ({ id: company.id, name: company.name }));
}

/** The people with some ids, each with their company. @server */
export function peopleByIds(ids: string[]): PersonEntry[] {
  if (ids.length === 0) {
    return [];
  }

  return workClients.contactsByIds(ids).map((person) => {
    return { id: person.id, name: person.name, companyId: person.clientId };
  });
}

/**
 * The people a package asked for: the ones with the ids, or the first
 * twenty whose name or email holds what a person typed, of one company
 * when the question names one.
 *
 * @server
 */
export function people(question: DirectoryQuestion): Entry[] {
  if (question.ids) {
    return peopleByIds(question.ids).map((person) => ({ id: person.id, name: person.name }));
  }

  const found = workClients.searchContacts(question.search ?? "", { clientId: question.companyId ?? undefined });

  return found.map((person) => ({ id: person.id, name: person.name }));
}
