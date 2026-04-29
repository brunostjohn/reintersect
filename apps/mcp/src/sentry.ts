/* eslint-disable @typescript-eslint/no-unused-vars */

import type { NodeOptions } from "@sentry/node";
import { NodeSdk } from "@effect/opentelemetry";
import * as OtelApi from "@opentelemetry/api";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { registerInstrumentations } from "@opentelemetry/instrumentation";
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis";
import { PinoInstrumentation } from "@opentelemetry/instrumentation-pino";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace-node";
import { PrismaInstrumentation } from "@prisma/instrumentation";
import { effectIntegration } from "@reintersect/effect/utils";
import { effectLayer as sentryEffectLayer } from "@sentry/effect";
import {
  extraErrorDataIntegration,
  init,
  postgresIntegration,
  prismaIntegration,
  redisIntegration,
  validateOpenTelemetrySetup,
  vercelAIIntegration,
  zodErrorsIntegration,
} from "@sentry/node";
import { SentrySpanProcessor } from "@sentry/opentelemetry";
import { Layer } from "effect";
import { sentryIntegration } from "posthog-node";
import { env } from "@/env";
import { posthog } from "@/posthog";

if (!process.versions.bun) {
  // this is a fucking ugly hack
  (globalThis as any).COMMIT_SHORT_SHA = "unspecified";
}

declare const COMMIT_SHORT_SHA: string;

OtelApi.context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());

const prismaInstrumentation =
  process.env.VITEST || process.env.IN_PLAYWRIGHT
    ? undefined
    : new PrismaInstrumentation({
        enabled: true,
      });

if (!(process.env.VITEST || process.env.IN_PLAYWRIGHT)) {
  registerInstrumentations({
    instrumentations: [
      new IORedisInstrumentation(),
      getNodeAutoInstrumentations(),
      prismaInstrumentation!,
      new PinoInstrumentation(),
    ],
  });
}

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
const sentryOptions: NodeOptions =
  process.env.VITEST || process.env.IN_PLAYWRIGHT
    ? {}
    : {
        dsn: env.SENTRY_DSN,
        skipOpenTelemetrySetup: true,
        tracesSampleRate: 1.0,
        integrations: [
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
        release: COMMIT_SHORT_SHA ?? "unspecified",
        onFatalError: (error) => {
          console.error(error, "A Sentry error occurred");
        },
        ignoreErrors: ["Connection is closed.", "BuildMessage", "NOT_FOUND"],
      };

const isTest = !!(process.env.VITEST || process.env.IN_PLAYWRIGHT);
const isLocalDev = process.env.APP_STAGE === "local-dev";
const isDeployed = !(isTest || isLocalDev);

if (!isTest) init(sentryOptions);

const localExporter = new BatchSpanProcessor(new OTLPTraceExporter({}));

const spanProcessors =
  isTest || !traceExporter
    ? [localExporter]
    : [localExporter, new BatchSpanProcessor(traceExporter)];

export const effectOpenTelemetry = NodeSdk.layer(() => ({
  resource: {
    serviceName: "reintersect-mcp",
  },
  spanProcessor: isDeployed ? [...spanProcessors, new SentrySpanProcessor()] : spanProcessors,
}));

export const SentryLayer = isTest ? Layer.empty : sentryEffectLayer(sentryOptions);

if (!isTest) validateOpenTelemetrySetup();
