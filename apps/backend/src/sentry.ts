/* eslint-disable @typescript-eslint/no-unused-vars */

import { register } from "node:module";
import * as OtelApi from "@opentelemetry/api";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { registerInstrumentations } from "@opentelemetry/instrumentation";
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace-node";
import { PrismaInstrumentation } from "@prisma/instrumentation";
import {
  isTelemetryExporterRequest,
  localOtlpTraceExporterOptions,
  makeGlobalNodeTelemetryLayer,
} from "@reintersect/effect/telemetry";
import { effectIntegration } from "@reintersect/effect/utils";
import { bunServerIntegration } from "@sentry/bun";
import { effectLayer as sentryEffectLayer } from "@sentry/effect";
import * as Sentry from "@sentry/node";
import { postgresIntegration, vercelAIIntegration, zodErrorsIntegration } from "@sentry/node";
import {
  SentryPropagator,
  SentrySampler,
  SentrySpanProcessor,
  setOpenTelemetryContextAsyncContextStrategy,
  setupEventContextTrace,
} from "@sentry/opentelemetry";
import { Layer } from "effect";
import { sentryIntegration } from "posthog-node";
import { env } from "#env";
import { posthog } from "#posthog";
import { isHookTransaction, scrubHookTokens } from "#sentryScrub";

declare const COMMIT_SHORT_SHA: string;

if (!process.env.VITEST) register("@opentelemetry/instrumentation/hook.mjs");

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
      getNodeAutoInstrumentations({
        "@opentelemetry/instrumentation-http": {
          ignoreOutgoingRequestHook: isTelemetryExporterRequest,
        },
      }),
      prismaInstrumentation!,
    ],
  });
}

const isTest = !!(process.env.VITEST || process.env.IN_PLAYWRIGHT);
const isLocalDev = process.env.APP_STAGE === "local-dev";
const isDeployed = !(isTest || isLocalDev);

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
            recordInputs: false,
            recordOutputs: false,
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
        beforeSend: scrubHookTokens,
        beforeSendTransaction: (event) => (isHookTransaction(event) ? null : event),
      };

if (!isTest) Sentry.init(sentryOptions);

const sentryClient = isDeployed ? Sentry.getClient() : undefined;

if (sentryClient) {
  setupEventContextTrace(sentryClient);
  setOpenTelemetryContextAsyncContextStrategy();
  OtelApi.propagation.setGlobalPropagator(new SentryPropagator());
  OtelApi.context.setGlobalContextManager(new Sentry.SentryContextManager());
} else {
  OtelApi.context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
}

const makeSpanProcessors = () => {
  if (isTest) return [];
  if (isLocalDev)
    return [new BatchSpanProcessor(new OTLPTraceExporter(localOtlpTraceExporterOptions()))];

  return [
    new BatchSpanProcessor(
      new OTLPTraceExporter({
        url: "https://api.axiom.co/v1/traces",
        headers: {
          Authorization: `Bearer ${env.AXIOM_TOKEN}`,
          "X-Axiom-Dataset": env.AXIOM_TRACES_DATASET ?? env.AXIOM_DATASET,
        },
      }),
    ),
    new SentrySpanProcessor(),
  ];
};

export const effectOpenTelemetry = makeGlobalNodeTelemetryLayer({
  sampler: sentryClient ? new SentrySampler(sentryClient) : undefined,
  serviceName: "reintersect-backend",
  spanProcessors: makeSpanProcessors(),
});

export const SentryLayer = isTest ? Layer.empty : sentryEffectLayer(sentryOptions);

if (isDeployed) Sentry.validateOpenTelemetrySetup();
