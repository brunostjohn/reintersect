import swagger from "@elysiajs/swagger";
import { sentry } from "elysiajs-sentry";
import { extraErrorDataIntegration, prismaIntegration, redisIntegration } from "@sentry/bun";
import { sentryIntegration } from "posthog-node";
import { Logestic } from "logestic";
import { log } from "./log";
import { app } from "./app";
import { posthog } from "./posthog";
import { env } from "./env";

export { type Auth } from "./auth";
export { type App } from "./app";
export { ac } from "./auth/acl";

app
  .use(swagger())
  .use(Logestic.preset("common"))
  .use(
    sentry({
      dsn: env.SENTRY_DSN,
      tracesSampleRate: env.NODE_ENV === "production" ? 1.0 : 0.5,
      integrations: [
        prismaIntegration(),
        redisIntegration(),
        extraErrorDataIntegration(),
        sentryIntegration(posthog, {
          organization: env.SENTRY_ORG,
          projectId: parseInt(env.SENTRY_PROJECT_ID, 10),
        }),
      ],
      environment: env.NODE_ENV === "production" ? "production" : "development",
      release: env.GIT_VERSION_HASH,
      onFatalError: (error) => {
        log.error(error, "A Sentry error occurred");
      },
    })
  )
  .listen(3000, () => log.info("Server is running on port 3000"));
