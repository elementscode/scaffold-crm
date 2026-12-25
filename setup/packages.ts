import config from "#config";
import { ForbiddenError, ValidationError, getAppUrl } from "@elements/app";
import * as accountingInvoices from "@elements/accounting-invoices";
import type { AccountingInvoicesOptions } from "@elements/accounting-invoices";
import { invoiceNumber, todayOn } from "@elements/accounting-invoices/models";
import type { InvoiceWithLines } from "@elements/accounting-invoices/models";
import * as ledger from "@elements/accounting-ledger";
import type { InvoicePosting } from "@elements/accounting-ledger/models";
import * as auth from "@elements/auth";
import * as authPassword from "@elements/auth-password";
import type { AuthPasswordOptions } from "@elements/auth-password";
import * as authTwoFactor from "@elements/auth-two-factor";
import * as crmActivities from "@elements/crm-activities";
import * as crmDeals from "@elements/crm-deals";
import * as email from "@elements/email";
import { MessageKind, SendOutcome } from "@elements/email/models";
import * as metricsSales from "@elements/metrics-sales";
import * as workChat from "@elements/work-chat";
import * as workClients from "@elements/work-clients";
import * as workTasks from "@elements/work-tasks";
import { TaskChange, WorkTasksAction } from "@elements/work-tasks/models";
import InvoiceEmail from "#app/emails/invoice";
import ResetEmail from "#app/emails/reset";
import { SendMentionJob } from "#app/jobs/send-mention";
import { companies, findCompany, people } from "#app/shared/directory";
import {
  authorizeAccountingInvoices,
  authorizeAccountingLedger,
  authorizeAuth,
  authorizeCrmActivities,
  authorizeCrmDeals,
  authorizeEmail,
  authorizeMetricsSales,
  authorizeWorkChat,
  authorizeWorkClients,
  authorizeWorkTasks,
} from "#app/shared/guard";
import { currentUserId, salesPeople } from "#app/shared/people";
import { leadReceived } from "#app/shared/leads";
import { billToOf, dealChanged } from "#app/shared/sales/cash";
import { companySections } from "#app/shared/sales/companies";
import { closedDeals, openDeals, owners, stageChanges } from "#app/shared/sales/facts";
import { companyIdOf, namesOf, recordOf } from "#app/shared/sales/records";
import { recordDealUpdate } from "#app/shared/sales/updates";

/*
 * Every package the app installs is set up here, with one configure call
 * each, and connected to the others through hooks. The web server, the job
 * worker and tests all load the setup folder, so a job reports to the same
 * hooks a request does.
 *
 * Every hook a package offers is passed, or a comment at its call says why
 * it is left out.
 */

// config.jsoc types its values generally (a string is a string), and a
// package types its options precisely, so a call whose options have a
// literal type casts. The package checks the value when the app starts.

// onSignIn and onSignOut are not passed: the app keeps no record of its own
// of who signed in.
auth.configure({
  authorize: authorizeAuth,
});

// Every email the app sends goes through the email package, which records
// the message on the Sent Email page and gives it to Elements to send.
//
// onBounced and onComplained are not passed: the package already stops mail
// to an address that bounced or complained. fetch is for its own tests.
email.configure(config.mail, {
  authorize: authorizeEmail,
});

// Sign in is a password, then a code from an authenticator app for a user
// who has set one up. The reset email is keyed on the reset's id, so one
// reset link is sent once.
//
// onSignUp is not passed: sign up is closed, and an admin adds each person.
// The one account the sign-up page takes is the owner's, from the link
// /signup#setup=<OWNER_SETUP_SECRET>.
authPassword.configure(config.authPassword as AuthPasswordOptions, {
  afterPassword: (user) => authTwoFactor.challenge(user),

  onResetRequested: (data) => {
    const url = `${getAppUrl()}/password/reset/${data.token}`;

    email.send({
      to: data.to,
      subject: data.subject,
      body: new ResetEmail({ layout: email.layoutData(), data, url }),
      kind: MessageKind.Transactional,
      userId: data.userId,
      idempotencyKey: `password-reset:${data.resetId}`,
    });
  },
});

authTwoFactor.configure(config.authTwoFactor, {});

// DEALS. A deal's owner is one of the sales team, and its company and
// contact are rows of the directory. The board marks a deal with no
// activity in 14 days from the latest entry on the deal's timeline.
//
// LEAD TO CASH, step 2: onDealChanged. A deal marked won makes its company
// a customer and drafts an invoice to it for the deal's amount, and a won
// deal opened again takes the invoice back (app/shared/sales/cash.ts). The
// hook runs inside the deal's own transaction, so a rep's reopen of a won
// deal whose invoice is sent, which the hook refuses, leaves the deal won.
//
// The same hook writes a line on the deal's timeline when the deal's stage
// or status changes, such as "Moved to Proposal by Imogen Ferreira"
// (app/shared/sales/updates.ts).
crmDeals.configure(config.crmDeals, {
  authorize: authorizeCrmDeals,
  currentUserId,
  users: salesPeople,
  companies,
  contacts: people,
  lastActivity: (dealIds) => crmActivities.latestActivityAt("deal", dealIds),

  onDealChanged: (event) => {
    dealChanged(event);
    recordDealUpdate(event);
  },
});

// ACTIVITIES. A timeline is on a deal, a company or a person. A next step
// a person adds while logging becomes a task of the tasks package, assigned
// to the person and due on the day they chose. The task is about the record
// the activity was logged on (a deal before a person, a person before a
// company), so it is on that record's task list, and it is filed under the
// record's company, or for a record with none under the first company the
// activity names.
//
// A next step is a new task, so the tasks' hook decides it as it decides a
// task added on the record's own list: a rep adds one on a deal or a
// company they own, and a manager on any. The hook is asked before the task
// is written, and the package calls createFollowUp inside the transaction
// that writes the activity, so a refused next step refuses its activity
// too and nothing is logged. A rep logs an activity with no next step on
// any record.
crmActivities.configure({
  authorize: authorizeCrmActivities,
  currentUserId,
  users: salesPeople,
  subjects: namesOf,

  createFollowUp: (followUp) => {
    const subject = recordOf(followUp.activity.subjects);
    const others = followUp.activity.subjects.map(companyIdOf).find((id) => id !== null);
    const companyId = (subject === null ? null : companyIdOf(subject)) ?? others;

    if (!companyId) {
      throw new ValidationError("A next step needs a company. Add a company to this record first.");
    }

    const allowed = authorizeWorkTasks(WorkTasksAction.ManageTasks, {
      userId: followUp.activity.loggedByUserId,
      subject,
      clientId: companyId,
      assigneeUserId: followUp.userId,
      change: TaskChange.Add,
    });

    if (!allowed) {
      throw new ForbiddenError();
    }

    workTasks.recordTask({
      clientId: companyId,
      subject,
      title: followUp.title,
      notes: `Next step after: ${followUp.activity.subject}`,
      assigneeUserId: followUp.userId,
      dueOn: followUp.dueOn,
      billable: false,
    });
  },
});

// CHAT. A conversation is on a deal or a company, and everyone in sales
// can read and write it. A person a message mentions gets an email: the
// job is scheduled inside the message's transaction, so it is sent only for
// a message that was saved.
//
// onMessage is not passed: a message with no mention notifies nobody.
workChat.configure({}, {
  authorize: authorizeWorkChat,
  currentUserId,
  users: (ids) => salesPeople().filter((person) => ids.includes(person.id)),
  mentionable: () => salesPeople(),
  subjects: (subjects) => namesOf(subjects).map((named) => ({ kind: named.kind, id: named.id, title: named.name })),

  onMention: (mention) => {
    new SendMentionJob(mention).schedule();
  },
});

// METRICS. The forecast and the team's numbers have no table: they are
// counted from the deals and from the latest activity on each deal.
metricsSales.configure(config.metricsSales, {
  authorize: authorizeMetricsSales,
  openDeals,
  closedDeals,
  owners,
  stageChanges,
});

// COMPANIES AND PEOPLE. A company's owner is one of the sales team, and its
// deals, open tasks and invoices are cards on its page.
//
// LEAD TO CASH, step 1: onLead. The public site's "Talk to sales" form adds a
// company with the lifecycle "lead" and its person, and the hook makes the
// lead an open deal with no owner and its message a note on the deal's
// timeline (app/shared/leads.ts). The form changes no customer: a lead with
// a customer's name or a known person's email is a new company, and its
// note names the possible match.
//
// amounts is not passed: the pages are shown without billing, so they have
// no amounts. onSaved is not passed: no other package keeps a copy of a
// company.
workClients.configure(config.workClients, {
  authorize: authorizeWorkClients,
  users: salesPeople,
  currentUserId,
  sections: companySections,
  onLead: leadReceived,
});

/* Every company with its name, archived ones too: the tasks package reads a
   company's name from this list. The app bills no time, so the rate is 0. */
function companyNames(): { id: string; name: string; defaultRateCents: number }[] {
  return workClients.listClients().map((company) => ({ id: company.id, name: company.name, defaultRateCents: 0 }));
}

// TASKS. A task is about a deal, a company or a person, is filed under the
// record's company and is assigned to one of the sales team.
//
// createInvoice is not passed: the app bills deals, not time.
workTasks.configure(config.workTasks, {
  authorize: authorizeWorkTasks,
  currentUserId,
  clients: companyNames,
  users: salesPeople,
});

/* An invoice's number as it is printed, such as "INV-0412". */
function numberOf(invoice: InvoiceWithLines): string {
  return invoiceNumber(invoice.number, config.accountingInvoices.numberPrefix);
}

/* An issued invoice as the ledger posts it. Issuing and voiding both use it. */
function issuedOf(invoice: InvoiceWithLines): InvoicePosting {
  return {
    source: "invoice",
    sourceId: invoice.id,
    postedOn: invoice.issuedOn ?? todayOn(),
    memo: `${numberOf(invoice)}, ${invoice.billToName}`,
    amountCents: invoice.totalCents,
  };
}

// INVOICES.
//
// LEAD TO CASH, step 3: onIssued. Sending an invoice posts it to the books:
// the ledger's postInvoice debits Accounts Receivable and credits Sales.
//
// LEAD TO CASH, step 4: onPaid. A payment posts a receipt: postReceipt
// debits Checking and credits Accounts Receivable.
//
// Each entry is posted in the same database transaction as the invoice's
// own write, with the invoice's id or the payment's id as its source, which
// is how the invoice's page finds its entries. A void reverses the issue
// entry. An invoice with no billing email is not emailed, and its page
// shows the link to copy.
//
// onLineRemoved is not passed: a line bills a deal, and a deal keeps no
// mark of being billed.
accountingInvoices.configure(config.accountingInvoices as AccountingInvoicesOptions, {
  authorize: authorizeAccountingInvoices,

  billTo: (clientId) => {
    const company = findCompany(clientId);

    return company === null ? null : billToOf(company);
  },

  onIssued: (invoice) => {
    ledger.postInvoice(issuedOf(invoice));
  },

  onPaid: (payment, invoice) => {
    ledger.postReceipt({
      source: "invoice.payment",
      sourceId: payment.id,
      postedOn: payment.paidOn,
      memo: `Payment on ${numberOf(invoice)}, ${invoice.billToName}`,
      amountCents: payment.amountCents,
    });
  },

  onVoided: (invoice) => {
    // The entry posted when the invoice was issued, found by the id
    // issuedOf gave the ledger. An invoice with no entry reverses nothing.
    const issued = ledger.findPosting("invoice", invoice.id);

    if (issued === undefined) {
      return;
    }

    ledger.reverse(issued.id, {
      postedOn: todayOn(),
      memo: `Void ${numberOf(invoice)}, ${invoice.billToName}`,
    });
  },

  sendInvoice: (data) => {
    if (data.to === null) {
      return false;
    }

    const url = `${getAppUrl()}/pay/${data.token}`;

    const sent = email.send({
      to: data.to,
      subject: data.subject,
      body: new InvoiceEmail({ layout: email.layoutData(), data, url }),
      kind: MessageKind.Transactional,
      idempotencyKey: data.idempotencyKey,
    });

    // An address on the suppression list gets no mail, and the invoice's
    // page then shows the link to copy.
    return sent.outcome === SendOutcome.Sent || sent.outcome === SendOutcome.Duplicate;
  },
});

// The books. No classify hook is passed: the app imports no bank
// transactions, and every entry is posted by a hook above or by hand.
ledger.configure({}, {
  authorize: authorizeAccountingLedger,
});
