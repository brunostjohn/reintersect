import { sentryIntegration } from "posthog-node";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace-node";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { SentryPropagator, SentrySampler, SentrySpanProcessor } from "@sentry/opentelemetry";
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { PinoInstrumentation } from "@opentelemetry/instrumentation-pino";
import { PrismaInstrumentation } from "@prisma/instrumentation";
import { dev } from "@/dev";
import {
  init as initSentry,
  prismaIntegration,
  redisIntegration,
  extraErrorDataIntegration,
  SentryContextManager,
  vercelAIIntegration,
  zodErrorsIntegration,
} from "@sentry/node";
import { posthog } from "@/posthog";
import { log } from "@/worker/log";
import { register } from "node:module";
import { env } from "../env";
import { effectIntegration } from "../utils/effectSentry";
if (!process.env.VITEST && !process.env.IN_PLAYWRIGHT)
  register("@opentelemetry/instrumentation/hook.mjs");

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
          Authorization: `Bearer ${env.AXIOM_TOKEN}`,
          "X-Axiom-Dataset": env.AXIOM_DATASET,
        },
      });

if (!dev && process.env.REINTERSECT_WORKER && !process.env.VITEST && !process.env.IN_PLAYWRIGHT) {
  const client = initSentry({
    dsn: "https://f3f41eea0f78fac24d7d65da62b11162@o4508829613686784.ingest.de.sentry.io/4509559456792656",
    skipOpenTelemetrySetup: false,
    tracesSampleRate: process.env.APP_ENV === "production" ? 1.0 : 1.0,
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
      effectIntegration,
    ],
    environment:
      process.env.APP_ENV === "production" || process.env.APP_STAGE !== "production"
        ? "production"
        : "development",
    release: process.env.RAILWAY_GIT_COMMIT_SHA ?? "unspecified",
    onFatalError: (error) => {
      log.error(error, "A Sentry error occurred");
    },
    ignoreErrors: ["Connection is closed.", "BuildMessage", "NOT_FOUND"],
  });

  const sdk = new NodeSDK({
    serviceName: "reintersect-background-jobs",
    spanProcessors: [
      new BatchSpanProcessor(new OTLPTraceExporter({})),
      new SentrySpanProcessor(),
      new BatchSpanProcessor(traceExporter!),
    ],
    sampler: new SentrySampler(client!),
    instrumentations: [
      new IORedisInstrumentation(),
      getNodeAutoInstrumentations(),
      prismaInstrumentation!,
      new PinoInstrumentation(),
    ],
    traceExporter: new OTLPTraceExporter({}),
    textMapPropagator: new SentryPropagator(),
    contextManager: new SentryContextManager(),
  });

  sdk.start();
}
