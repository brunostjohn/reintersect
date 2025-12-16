import { NodeSdk } from "@effect/opentelemetry";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis";
import { PinoInstrumentation } from "@opentelemetry/instrumentation-pino";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace-node";
import { PrismaInstrumentation } from "@prisma/instrumentation";

const prismaInstrumentation = new PrismaInstrumentation({
  middleware: true,
  enabled: true,
});

export const testEffectOpenTelemetry = NodeSdk.layer(() => ({
  resource: {
    serviceName: "reintersect-backend",
  },
  spanProcessor: [new BatchSpanProcessor(new OTLPTraceExporter({}))],
  instrumentations: [
    new IORedisInstrumentation(),
    getNodeAutoInstrumentations(),
    prismaInstrumentation,
    new PinoInstrumentation(),
  ],
  traceExporter: new OTLPTraceExporter({}),
}));
