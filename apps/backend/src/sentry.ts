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
if (!process.env.VITEST) register("@opentelemetry/instrumentation/hook.mjs");

const prismaInstrumentation =
  process.env.VITEST || process.env.IN_PLAYWRIGHT
    ? undefined
    : new PrismaInstrumentation({
        middleware: true,
        enabled: true,
      });

const traceExporter =
  process.env.VITEST || process.env.IN_PLAYWRIGHT
    ? undefined
    : new OTLPTraceExporter({
        url: "https://api.axiom.co/v1/traces",
        headers: {
          Authorization: `Bearer ${Resource.AXIOM_TOKEN.value}`,
          "X-Axiom-Dataset": process.env.AXIOM_DATASET!,
        },
      });

const client =
  process.env.VITEST || process.env.IN_PLAYWRIGHT
    ? undefined
    : Sentry.init({
        dsn: Resource.SENTRY_DSN.value,
        skipOpenTelemetrySetup: true,
        tracesSampleRate:
          process.env.APP_ENV === "production" || process.env.APP_STAGE !== "production"
            ? 1.0
            : 1.0,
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

const otel =
  process.env.VITEST || process.env.IN_PLAYWRIGHT
    ? undefined
    : opentelemetry({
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
  spanProcessor:
    process.env.VITEST || process.env.IN_PLAYWRIGHT
      ? [new BatchSpanProcessor(new OTLPTraceExporter({}))]
      : [
          new BatchSpanProcessor(new OTLPTraceExporter({})),
          new SentrySpanProcessor(),
          new BatchSpanProcessor(traceExporter),
        ],
  sampler: process.env.VITEST || process.env.IN_PLAYWRIGHT ? new SentrySampler(client!) : undefined,
  instrumentations:
    process.env.VITEST || process.env.IN_PLAYWRIGHT
      ? []
      : [
          new IORedisInstrumentation(),
          getNodeAutoInstrumentations(),
          prismaInstrumentation,
          new PinoInstrumentation(),
        ],
  traceExporter: new OTLPTraceExporter({}),
  textMapPropagator:
    process.env.VITEST || process.env.IN_PLAYWRIGHT ? new SentryPropagator() : undefined,
  contextManager:
    process.env.VITEST || process.env.IN_PLAYWRIGHT ? new SentryContextManager() : undefined,
}));

if (!process.env.VITEST && !process.env.IN_PLAYWRIGHT) Sentry.validateOpenTelemetrySetup();

export function sentry() {
  return process.env.VITEST || process.env.IN_PLAYWRIGHT
    ? new Elysia()
    : new Elysia()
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
        );
}
