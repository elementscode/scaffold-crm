![The CRM scaffold's home page, for a company that installs commercial refrigeration: the headline, a Talk to sales button, and the service area, site survey and service call details.](.github/crm.png)

# CRM

CRM is a scaffold for a company whose sales team sells to businesses: a
public site with a "Talk to sales" form, and a sales side with a live
pipeline board, deals, companies and people, an activity timeline and a
conversation on every record, tasks, a forecast, invoices for won deals, the
books, and a weekly email to each rep.

Install Elements and run this scaffold from its page:
https://elements.dev/scaffolds/crm

With Elements installed, `elements create <name> -from=elementscode/scaffold-crm`
creates a project from this scaffold.

## Sign-Ins

The app runs at `http://localhost:4000` with no keys, and its database starts
with the demo data of a company that installs commercial refrigeration: its
companies and people, open, won and lost deals, logged activities, tasks,
invoices and payments, ending on the day the database is created. The public
site is at `/`. The company's own people work at `/b`.

Sign in with one click as a demo user: the sign-in page, `/signin`, lists
six on a card. Every demo user's password is `demo-password`.

- Rosalind Penhaligon, Owner. Roles `sales`, `manager` and `admin`: every
  page under `/b`.
- Desmond Asante, Sales manager. Roles `sales` and `manager`: everyone's
  deals, the Forecast and Sales pages for the team, the invoices and the
  books.
- Imogen Ferreira, Kwame Petrakis, Odalys Zeller and Emre Demirci, Sales
  reps. Role `sales`: the pipeline, the deals, the companies and people,
  tasks, activities and conversations. A rep sees every deal and company,
  changes the deals and companies they own and the tasks on them, and gets
  the Forecast and Sales pages for their own deals.

The role names `sales`, `manager` and `admin` are declared in
`app/migrations/20261224200000-role-names.migration.sql`, which every
environment applies.

## Tour

1. Signed out, send the "Talk to sales" form of the home page, `/`. Then
   sign in as Rosalind Penhaligon: the company is a lead on Companies,
   `/b/companies`, with an open deal in the first stage.
2. Pipeline, `/b/pipeline`, is the board of open deals by stage, with the
   count and the amount of each stage. Drag a card to another stage.
3. Open a deal from Deals, `/b/deals`. Its page has the stages, a form that
   logs a call, a meeting, a note or an email with a next step, the deal's
   tasks, its history and its conversation.
4. Sign in as a second demo user in a second browser and open the same
   deal. Each person sees the other's stage moves, activities, tasks and
   messages at once, and a card of the pipeline board counts the unread
   messages of its deal.
5. Press "Mark won" on a deal that has a company and an amount. The company
   becomes a customer, and the deal's page links the draft invoice on
   Invoices, `/b/invoices`.
6. Send the invoice and record a payment on the invoice's page. Statements,
   `/b/books/statements`, then has the sale and the receipt.
7. Forecast, `/b/forecast`, has the won and the weighted open amounts by
   month for this quarter and the next. Sales, `/b/metrics`, has the open
   pipeline, the win rate and the amount won.
8. Run `elements run app/scripts/weekly-email.ts`, then open Sent Email,
   `/b/email/messages`, for each rep's weekly email.
   `/dev/emails/weekly/rep` and `/dev/emails/weekly/manager` show the two
   emails in the browser.

## Features

- A live pipeline board. A card dragged to another stage moves on every
  open board. In our test with two signed-in browsers, the move reached the
  second browser in about 150 ms.
- Live conversation on any record. A deal, a company and a person each have
  a conversation with mentions, unread counts and an inbox, and a person
  who is mentioned gets an email.
- An activity timeline. Calls, meetings, notes and emails logged on a deal,
  a company or a person, with an outcome and a next step that becomes a
  task. A stage change writes its own line, such as "Moved to Proposal by
  Imogen Ferreira".
- Lead to cash on one database. The public form adds the company as a lead
  with an open deal. A won deal makes the company a customer and drafts the
  invoice, sending the invoice posts it to the books, and a recorded
  payment posts its receipt.
- Forecast and sales numbers. Won and weighted open amounts by month, the
  open pipeline, the win rate and each person's results, counted from the
  deals.
- A weekly email. Every Monday at 8:00, server time, a scheduled job emails
  each rep the deals closing this week, the deals that went 14 days with
  nothing logged and the tasks due, and each manager the deals won last week
  and the forecast for the quarter. A person gets one email for a week.
- Companies and people. A company's lifecycle from lead to customer, the
  people at each, and a CSV import.
- Sign-in. Email and password, a reset link, and a code from an
  authenticator app as a second step.

## Packages

- `@elements/crm-deals`: the pipeline board, the deals table, a deal's page
  and the pipelines settings.
- `@elements/crm-activities`: the calls, meetings, notes and emails logged
  on a deal, a company or a person, as a live timeline, the line the app
  writes on a deal's timeline when its stage changes, and the team's feed.
- `@elements/work-chat`: the live conversation on a deal, a company or a
  person, the unread counts and the inbox.
- `@elements/work-clients`: the companies and the people at each, a
  company's lifecycle from lead to customer, the import from a CSV file, and
  the lead the public form adds.
- `@elements/work-tasks`: the tasks pages, the live list of the tasks about
  a deal, a company or a person, and the next step a person adds while
  logging an activity.
- `@elements/metrics-sales`: the forecast and the sales team's numbers,
  counted from the deals.
- `@elements/accounting-invoices`: the invoice of each won deal and its
  payments.
- `@elements/accounting-ledger`: the double-entry books and the financial
  statements.
- `@elements/email`: every email the scaffold sends, with a layout, a log and
  a suppression list.
- `@elements/auth`: the users, their roles and the role checks a route calls.
- `@elements/auth-password`: sign in with an email and a password, and the
  reset link.
- `@elements/auth-two-factor`: a code from an authenticator app as a second
  step at sign in.
- `@elements/ui`: the templates and styles every page is made of.

## Connections

`setup/packages.ts` has one `configure` call for each package. A package
reports an event by calling a hook, a function passed to its `configure`
call, and the hook calls another package.

- The public form adds a lead and an open deal: the form calls `createLead`
  of the companies package, and `onLead` of `workClients.configure` is
  `leadReceived` in `app/shared/leads.ts`, which adds the deal, gives it the
  source Website and saves the message as a note.
- A deal marked won makes its company a customer and drafts an invoice for
  the deal's amount: `onDealChanged` of `crmDeals.configure` calls
  `dealChanged` in `app/shared/sales/cash.ts`.
- A won deal that is opened again takes its invoice back:
  `takeBackInvoiceFor` in `app/shared/sales/cash.ts` deletes a draft and
  voids a sent invoice that is still unpaid, for a manager. A rep reopens
  a won deal while its invoice is a draft. A deal whose invoice has a
  payment stays won.
- A deal whose stage or status changes gets a line on its timeline:
  `onDealChanged` also calls `recordDealUpdate` in
  `app/shared/sales/updates.ts`.
- A sent invoice posts a journal entry: `onIssued` of
  `accountingInvoices.configure` calls `ledger.postInvoice`, which debits
  Accounts Receivable and credits Sales.
- A payment posts a receipt: `onPaid` calls `ledger.postReceipt`, which
  debits Checking and credits Accounts Receivable.
- A void reverses the invoice's entry: `onVoided` calls `ledger.reverse`.
- A next step added while logging an activity becomes a task: `createFollowUp`
  of `crmActivities.configure` calls `workTasks.recordTask`.
- A person mentioned in a conversation is emailed: `onMention` of
  `workChat.configure` schedules `SendMentionJob` in
  `app/jobs/send-mention.ts`.
- The Forecast and Sales pages count the deals: `openDeals`, `closedDeals`,
  `owners` and `stageChanges` of `metricsSales.configure`, in
  `app/shared/sales/facts.ts`.
- A deal's page shows when the deal last had an activity: `lastActivity` of
  `crmDeals.configure` calls `crmActivities.latestActivityAt`.

## Layout

- `app/routes.ts` lists every route, with the middleware that sends a
  person who is not signed in to the sign-in page, and
  `app/shared/routes.ts` lists the routes anyone may open. Every other
  route needs a signed-in user and checks its own role in its first line.
  `index.ts` mounts the list and schedules the jobs: the weekly email and
  the daily check of the books.
- `app/pages` has one page for each route. A page's template passes the
  package's page the `links` that page leads to, so every address is
  written in the app. `app/shared/links.ts` has the address of each
  record's page.
- `app/pages/deals/deal`, `app/pages/companies/company` and
  `app/pages/people/person` also place the record's activity timeline, its
  tasks and its conversation on the package's page.
- `setup/packages.ts` has every `configure` call and every hook.
- `app/shared/sales` has the functions the hooks call, and
  `app/shared/guard.ts` decides who may do what, with one table of roles for
  each package.
- `app/shared/templates/site-layout/index.ehtml` is the menu of the pages
  under `/b`.
- `app/pages/home` is the public site, one template for each block, and
  `app/shared/leads.ts` is the function its form calls.
- `app/emails` and `app/jobs` have the emails and the jobs that send them.
  `ScheduleWeeklyEmailsJob` is in `app/jobs/weekly-email.ts`. On your own
  machine `/dev/emails/mention`, `/dev/emails/invoice` and
  `/dev/emails/reset` show the other three emails in the browser.
- `app/migrations` has the reference rows and the demo data.
- `config.jsoc` has the packages, their settings and the name of each key.

## Keys

The scaffold runs with no keys, and `config.jsoc` reads each key by name.
`config/env/development.env` is tracked by git and holds the development
values of the three signing secrets. A key of a real service, such as `SMTP_PASSWORD`, goes in `config/env/development.env` for
development and in `config/env/production.env`, a file git ignores, for a
deploy.

- Signing secrets. `EMAIL_SIGNING_SECRET` signs unsubscribe links,
  `INVOICE_TOKEN_SECRET` signs the link a customer opens to read an invoice,
  and `OWNER_SETUP_SECRET` is the value of the link that creates the owner's
  account. `config.jsoc` reads each with `env!()`. A deploy must set each to a long
  random value in `config/env/production.env`: the build stops with an
  error that names the variable until it is set.
- Email. In development Elements writes each email to its log, and the Sent
  Email page at `/b/email/messages` lists each message. `EMAIL_LIVE=true`
  with `SMTP_HOST`, `SMTP_USER` and `SMTP_PASSWORD` sends the emails.
- Amazon SES. With `SES_CONFIGURATION_SET` and `SES_SNS_TOPIC_ARN` the
  webhook at `/email/hooks/sns` records each delivery, bounce and complaint
  that Amazon SES reports.
- `DEMO=false` removes the demo users' card from the sign-in page. The card
  is drawn on a development machine only: a deploy machine draws none.
- `PORT` changes the port: `server.port` in `config.jsoc` reads it, and a
  `PORT` line in `config/env/development.env` sets it.

## Sample Data

The demo data is a migration, the file of `app/migrations` whose name ends
`demo-company.migration.sql`, applied in development only. It is SQL that
computes every date when it is applied, so the team's history ends on the
day the database is created. The chart of accounts is a second migration,
which every environment applies. `app/demo/users.ts` lists the demo users of
the sign-in page.

To start again from the demo data, delete the development database and apply
the migrations again:

```bash
elements db reset -force
elements db migrate
```

## Tests

The build runs the tests on every save, and `elements test` prints the
results. The test files are the `*.test.ts` files of `app/shared` and
`app/pages/today`. They cover the lead and the deal the public form adds, a
won deal's invoice and the invoice taken back when the deal is opened again,
the line a stage change writes on a deal's timeline, the rows of the weekly
email, the Today page and the role tables. See `elements man tests`.

## Deploy

```bash
elements deploy
```

`elements deploy` copies the app to an Ubuntu machine over SSH, runs the
tests, applies the migrations and serves the app. For the first machine,
follow `elements man deploy/aws`. `elements man deploy` has the rest.

Run `elements deploy domain` in the project, after the machine exists and
before the first deploy. The command gives the app a generated name under
elements.online, so the app is served over HTTPS from its first deploy. For a
domain of your own, see `elements man deploy/domain`.

A deploy reads `config/env/production.env`, a file git ignores. Before the
first deploy, run these three lines from the project folder. Each writes one
signing secret, a long random value, to that file:

```bash Terminal
printf '\nEMAIL_SIGNING_SECRET=%s\n' "$(openssl rand -hex 32)" >> config/env/production.env
printf '\nINVOICE_TOKEN_SECRET=%s\n' "$(openssl rand -hex 32)" >> config/env/production.env
printf '\nOWNER_SETUP_SECRET=%s\n' "$(openssl rand -hex 32)" >> config/env/production.env
```

On Windows, in PowerShell:

```bash Terminal
$b = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); Add-Content config/env/production.env ("`nEMAIL_SIGNING_SECRET=" + (($b | ForEach-Object { $_.ToString("x2") }) -join ""))
$b = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); Add-Content config/env/production.env ("`nINVOICE_TOKEN_SECRET=" + (($b | ForEach-Object { $_.ToString("x2") }) -join ""))
$b = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); Add-Content config/env/production.env ("`nOWNER_SETUP_SECRET=" + (($b | ForEach-Object { $_.ToString("x2") }) -join ""))
```

Email is optional. `EMAIL_LIVE=true` with `SMTP_HOST`, `SMTP_USER` and
`SMTP_PASSWORD` in the same file sends the emails, and `elements man
deploy/email` writes those lines for Amazon SES. `SES_CONFIGURATION_SET` and
`SES_SNS_TOPIC_ARN` record each delivery, bounce and complaint.

The demo migration applies in development only, so a deploy starts with the
chart of accounts and the role names. After the deploy, open
`/signup#setup=<the value of OWNER_SETUP_SECRET>` once and create your
account. That account is the owner.

## Changes

The code is yours to change, with an agent or by hand.

- `elements package search payroll` finds the packages for a feature before
  you write the feature, and `elements package show @elements/payroll`
  prints a package's README.
- `elements install @elements/payroll` adds a package. Then add its
  `configure` call to `setup/packages.ts` and its pages to `app/routes.ts`.
- `elements man` lists the manual's pages, and `elements man start/packages`
  says how to connect two packages.

## Support

Questions go to support@elements.dev. The other scaffolds are at
[elements.dev/scaffolds](https://elements.dev/scaffolds).

## License

MIT. See `LICENSE`.
