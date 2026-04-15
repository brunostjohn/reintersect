/* eslint-disable @typescript-eslint/no-unused-vars */
/** biome-ignore-all lint/style/noNonNullAssertion: there's a lot of nulling happening for tests and such. you can manually see that the logic is sound. */

import { register } from "node:module";
import { NodeSdk } from "@effect/opentelemetry";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis";
import { PinoInstrumentation } from "@opentelemetry/instrumentation-pino";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace-node";
import { PrismaInstrumentation } from "@prisma/instrumentation";
import { effectIntegration } from "@reintersect/effect/utils";
import { bunServerIntegration } from "@sentry/bun";
import { effectLayer as sentryEffectLayer } from "@sentry/effect";
import * as Sentry from "@sentry/node";
import {
  postgresIntegration,
  SentryContextManager,
  vercelAIIntegration,
  zodErrorsIntegration,
} from "@sentry/node";
import { SentryPropagator, SentrySampler, SentrySpanProcessor } from "@sentry/opentelemetry";
import { Layer } from "effect";
import { sentryIntegration } from "posthog-node";
import { env } from "@/env";
import { posthog } from "@/posthog";

declare const COMMIT_SHORT_SHA: string;

if (!process.env.VITEST) register("@opentelemetry/instrumentation/hook.mjs");

const prismaInstrumentation =
  process.env.VITEST || process.env.IN_PLAYWRIGHT
    ? undefined
    : new PrismaInstrumentation({
        enabled: true,
      });

const traceExporter =
  process.env.VITEST || process.env.IN_PLAYWRIGHT
    ? undefined
    : new OTLPTraceExporter({
        url: "https://api.axiom.co/v1/traces",
        headers: {
          Authorization: `Bearer ${env.AXIOM_TOKEN}`,
          "X-Axiom-Dataset": env.AXIOM_DATASET,
        },
      });

// @ts-expect-error - monorepo type resolution skill issue, this works fine
const sentryOptions: Sentry.NodeOptions =
  process.env.VITEST || process.env.IN_PLAYWRIGHT
    ? {}
    : {
        dsn: env.SENTRY_DSN,
        skipOpenTelemetrySetup: true,
        tracesSampleRate: 1.0,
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
            organization: env.SENTRY_ORG,
            projectId: parseInt(env.SENTRY_PROJECT_ID, 10),
          }),
          vercelAIIntegration({
            recordInputs: true,
            recordOutputs: true,
          }),
          zodErrorsIntegration(),
          postgresIntegration(),
          effectIntegration,
        ],
        environment:
          process.env.APP_ENV === "production" || process.env.APP_STAGE === "production"
            ? "production"
            : "development",
        release: typeof COMMIT_SHORT_SHA !== "undefined" ? COMMIT_SHORT_SHA : "unspecified",
        onFatalError: (error) => {
          console.error(error, "A Sentry error occurred");
        },
        ignoreErrors: ["Connection is closed.", "BuildMessage", "NOT_FOUND"],
      };

const client =
  process.env.VITEST || process.env.IN_PLAYWRIGHT ? undefined : Sentry.init(sentryOptions);

export const effectOpenTelemetry = NodeSdk.layer(() => ({
  resource: {
    serviceName: "reintersect-background-jobs",
  },
  spanProcessor:
    process.env.VITEST || process.env.IN_PLAYWRIGHT
      ? [new BatchSpanProcessor(new OTLPTraceExporter({}))]
      : [
          new BatchSpanProcessor(new OTLPTraceExporter({})),
          new SentrySpanProcessor(),
          new BatchSpanProcessor(traceExporter!),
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

export const SentryLayer =
  process.env.VITEST || process.env.IN_PLAYWRIGHT ? Layer.empty : sentryEffectLayer(sentryOptions);

if (!(process.env.VITEST || process.env.IN_PLAYWRIGHT)) Sentry.validateOpenTelemetrySetup();
