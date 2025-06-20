/* eslint-disable @typescript-eslint/no-unused-vars */
import { opentelemetry } from "@elysiajs/opentelemetry";
import * as Sentry from "@sentry/bun";
import Elysia from "elysia";
import { env } from "@/env";
import { SentryPropagator, SentrySpanProcessor } from "@sentry/opentelemetry-node";
import {
  bunServerIntegration,
  extraErrorDataIntegration,
  prismaIntegration,
  redisIntegration,
} from "@sentry/bun";
import { posthog } from "./posthog";
import { log } from "./log";
import { sentryIntegration } from "posthog-node";
import { PrismaInstrumentation } from "@prisma/instrumentation";
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";

const prismaInstrumentation = new PrismaInstrumentation();

const otel = opentelemetry({
  spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter({})), new SentrySpanProcessor()],
  instrumentations: [
    getNodeAutoInstrumentations(),
    new IORedisInstrumentation(),
    prismaInstrumentation,
  ],
  traceExporter: new OTLPTraceExporter({}),
  textMapPropagator: new SentryPropagator(),
});

Sentry.init({
  dsn: env.SENTRY_DSN,
  tracesSampleRate: env.NODE_ENV === "production" ? 1.0 : 0.5,
  instrumenter: "otel",
  integrations: [
    bunServerIntegration(),
    prismaIntegration({
      prismaInstrumentation,
    }),
    redisIntegration({
      cachePrefixes: [
        "reintersect::team",
        "reintersect::bauth",
        "reintersect::chat",
        "reintersect::invite",
        "reintersect::member",
        "reintersect",
      ],
    }),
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
});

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
