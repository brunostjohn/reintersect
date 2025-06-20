/* eslint-disable @typescript-eslint/no-unused-vars */
import { register } from "node:module";
import { opentelemetry } from "@elysiajs/opentelemetry";
import * as Sentry from "@sentry/node";
import Elysia, { env } from "elysia";
import { SentryContextManager } from "@sentry/node";
import { SentryPropagator, SentrySampler, SentrySpanProcessor } from "@sentry/opentelemetry";
import { PrismaInstrumentation } from "@prisma/instrumentation";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { PinoInstrumentation } from "@opentelemetry/instrumentation-pino";
import { bunServerIntegration } from "@sentry/bun";
import { sentryIntegration } from "posthog-node";
import { nodeProfilingIntegration } from "@sentry/profiling-node";
import { posthog } from "./posthog";
register("@opentelemetry/instrumentation/hook.mjs");

const prismaInstrumentation = new PrismaInstrumentation({
  middleware: true,
  enabled: true,
});

const client = Sentry.init({
  dsn: env.SENTRY_DSN,
  skipOpenTelemetrySetup: true,
  tracesSampleRate: env.NODE_ENV === "production" ? 0.5 : 1.0,
  integrations: [
    bunServerIntegration(),
    nodeProfilingIntegration(),
    Sentry.prismaIntegration({
      prismaInstrumentation,
    }),
    Sentry.redisIntegration({
      cachePrefixes: [
        "reintersect::team",
        "reintersect::bauth",
        "reintersect::chat",
        "reintersect::invite",
        "reintersect::member",
        "reintersect",
      ],
    }),
    Sentry.extraErrorDataIntegration(),
    sentryIntegration(posthog, {
      organization: env.SENTRY_ORG,
      projectId: parseInt(env.SENTRY_PROJECT_ID, 10),
    }),
  ],
  environment: env.NODE_ENV === "production" ? "production" : "development",
  release: env.GIT_VERSION_HASH,
  onFatalError: (error) => {
    console.error(error, "A Sentry error occurred");
  },
});

const otel = opentelemetry({
  serviceName: "reintersect-backend",
  spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter({})), new SentrySpanProcessor()],
  sampler: new SentrySampler(client!),
  instrumentations: [
    new IORedisInstrumentation(),
    getNodeAutoInstrumentations(),
    prismaInstrumentation,
    new PinoInstrumentation(),
  ],
  traceExporter: new OTLPTraceExporter({}),
  textMapPropagator: new SentryPropagator(),
  contextManager: new SentryContextManager(),
});

Sentry.validateOpenTelemetrySetup();

export function sentry() {
  return (
    new Elysia()
      .decorate("Sentry", Sentry)
      .use(otel)
      // Capture exceptions
      .onError({ as: "global" }, function captureException({ error, Sentry }) {
        Sentry.captureException(error);
      })
      // Need this to inject attributes into the span
      // https://github.com/elysiajs/opentelemetry/issues/40
      .onAfterResponse(
        { as: "global" },
        function injectAttributes({
          body,
          cookie,
          params,
          request,
          response,
          route,
          server,
          store,
          headers,
          path,
          query,
        }) {}
      )
  );
}
