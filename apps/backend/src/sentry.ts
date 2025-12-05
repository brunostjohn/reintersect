/* eslint-disable @typescript-eslint/no-unused-vars */
import { opentelemetry } from "@elysiajs/opentelemetry";
import * as Sentry from "@sentry/node";
import { Elysia } from "elysia";
import {
  SentryContextManager,
  vercelAIIntegration,
  zodErrorsIntegration,
  postgresIntegration,
} from "@sentry/node";
import { SentryPropagator, SentrySampler, SentrySpanProcessor } from "@sentry/opentelemetry";
import { PrismaInstrumentation } from "@prisma/instrumentation";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { PinoInstrumentation } from "@opentelemetry/instrumentation-pino";
import { bunServerIntegration } from "@sentry/bun";
import { sentryIntegration } from "posthog-node";
import { posthog } from "./posthog";
import { register } from "node:module";
import { Resource } from "sst";
import { NodeSdk } from "@effect/opentelemetry";
register("@opentelemetry/instrumentation/hook.mjs");

const prismaInstrumentation = new PrismaInstrumentation({
  middleware: true,
  enabled: true,
});

const traceExporter = new OTLPTraceExporter({
  url: "https://api.axiom.co/v1/traces",
  headers: {
    Authorization: `Bearer ${Resource.AXIOM_TOKEN.value}`,
    "X-Axiom-Dataset": process.env.AXIOM_DATASET!,
  },
});

const client = Sentry.init({
  dsn: Resource.SENTRY_DSN.value,
  skipOpenTelemetrySetup: true,
  tracesSampleRate:
    process.env.APP_ENV === "production" || process.env.APP_STAGE !== "production" ? 1.0 : 1.0,
  integrations: [
    bunServerIntegration(),
    // nodeProfilingIntegration(),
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
      organization: Resource.SENTRY_ORG.value,
      projectId: parseInt(Resource.SENTRY_PROJECT_ID.value, 10),
    }),
    vercelAIIntegration({
      recordInputs: true,
      recordOutputs: true,
    }),
    zodErrorsIntegration(),
    postgresIntegration(),
  ],
  environment:
    process.env.APP_ENV === "production" || process.env.APP_STAGE !== "production"
      ? "production"
      : "development",
  release: process.env.GIT_VERSION_HASH ?? "unspecified",
  onFatalError: (error) => {
    console.error(error, "A Sentry error occurred");
  },
  ignoreErrors: ["Connection is closed.", "BuildMessage", "NOT_FOUND"],
});

const otel = opentelemetry({
  serviceName: "reintersect-backend",
  spanProcessors: [
    new BatchSpanProcessor(new OTLPTraceExporter({})),
    new SentrySpanProcessor(),
    new BatchSpanProcessor(traceExporter),
  ],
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

export const effectOpenTelemetry = NodeSdk.layer(() => ({
  resource: {
    serviceName: "reintersect-backend",
  },
  spanProcessor: [
    new BatchSpanProcessor(new OTLPTraceExporter({})),
    new SentrySpanProcessor(),
    new BatchSpanProcessor(traceExporter),
  ],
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
}));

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
