import { extraErrorDataIntegration, init, prismaIntegration, redisIntegration } from "@sentry/bun";
import { sentryIntegration } from "posthog-node";
import { app } from "./app";
import { log } from "./log";
import { env } from "./env";
import packageJson from "../package.json";
import { posthog } from "./posthog";

init({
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
  release: `reintersect-backend@${packageJson.version}-${env.NODE_ENV}`,
});

app.listen(3000, () => log.info("Server is running on port 3000"));
