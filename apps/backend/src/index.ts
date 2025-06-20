import { swagger } from "@elysiajs/swagger";
import { sentry } from "elysiajs-sentry";
import { extraErrorDataIntegration, prismaIntegration, redisIntegration } from "@sentry/bun";
import { sentryIntegration } from "posthog-node";
import { Logestic } from "logestic";
import { opentelemetry } from "@elysiajs/opentelemetry";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis";
import { PrismaInstrumentation } from "@prisma/instrumentation";
import { SentrySpanProcessor } from "@sentry/opentelemetry-node";
import { log } from "./log";
import { app } from "./app";
import { posthog } from "./posthog";
import { env } from "./env";
import { dev } from "./utils";

export { type Auth } from "./auth";
export { type App } from "./app";
export { ac } from "./auth/acl";

const extendedApp = app
  .use(swagger())
  .use(Logestic.preset("common"))
  .use(
    opentelemetry({
      instrumentations: [
        new IORedisInstrumentation(),
        new PrismaInstrumentation({ middleware: true }),
      ],
      spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter()), new SentrySpanProcessor()],
    })
  );

if (dev) {
  extendedApp.listen(3000, () => log.info("Server is running on port 3000"));
}

if (!dev) {
  extendedApp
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
}
