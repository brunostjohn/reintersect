import { NodeSdk } from "@effect/opentelemetry";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace-node";
import { PrismaInstrumentation } from "@prisma/instrumentation";

const prismaInstrumentation = new PrismaInstrumentation({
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
  ],
  traceExporter: new OTLPTraceExporter({}),
}));
