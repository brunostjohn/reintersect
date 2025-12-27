import "./sentry";

import { Logestic } from "logestic";
import { log } from "./log";
import { app } from "./app";
import { createWorld } from "@workflow/world-postgres";
import { dev } from "./dev";

export { type Auth } from "./auth";
export { type App } from "./app";
export { ac } from "./auth/acl";

const world = createWorld({
  connectionString: dev
    ? `postgresql://postgres:postgres@localhost:${process.env.IN_PLAYWRIGHT ? "5437" : "5432"}/postgres`
    : process.env.WORKFLOW_POSTGRES_URL!,
  jobPrefix: process.env.WORKFLOW_POSTGRES_JOB_PREFIX || "workflow_",
  queueConcurrency: parseInt(process.env.WORKFLOW_POSTGRES_WORKER_CONCURRENCY || "10", 10),
});

world.start?.().then(() => {
  log.info("Workflow world started");
  app
    .use(Logestic.preset("common"))
    .listen(process.env.IN_PLAYWRIGHT ? 3007 : 3000, () =>
      log.info("Server is running on port 3000")
    );
});
