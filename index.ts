import "./setup";
import { App, isDeployMachine } from "@elements/app";
import { clearViewers } from "@elements/work-chat";
import config from "#config";
import { CheckBooksJob } from "#app/jobs/check-books";
import { ScheduleWeeklyEmailsJob } from "#app/jobs/weekly-email";
import forbidden from "#app/pages/errors/forbidden";
import notFound from "#app/pages/errors/not-found";
import unhandled from "#app/pages/errors/unhandled";
import { DEV_ROUTES, ROUTES, mount, mountRoute } from "#app/routes";

const app = new App();

// Every route and the middleware in front of them are in app/routes.ts:
// who may open what is decided there, and each route is one row of its
// list.
mount(app, ROUTES);

// A preview of each email, on a local machine only.
if (!isDeployMachine()) {
  for (const route of DEV_ROUTES) {
    mountRoute(app, route);
  }
}

// Every Monday morning each rep is emailed their week, and each manager
// what was won last week and the forecast for the quarter. The job
// schedules one email job for each person.
app.cron("every monday at 8am", "weekly email", () => new ScheduleWeeklyEmailsJob().schedule());

// The books are checked every morning. A check that fails is written to
// the job log, and the Books Check page shows the same report.
app.cron("every day at 6am", "check the books", () => new CheckBooksJob().schedule());

app.error((req, res, err) => {
  switch (err.statusCode) {
    case 403:
      return forbidden(req, res, err);

    case 404:
      return notFound(req, res, err);

    default:
      return unhandled(req, res, err);
  }
});

app.start(config);

// Removes the "viewing now" rows this machine left when it last stopped.
clearViewers();
