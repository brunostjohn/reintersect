import { NodeSdk } from "@effect/opentelemetry";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis";
import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-node";
import { PrismaInstrumentation } from "@prisma/instrumentation";

const prismaInstrumentation = new PrismaInstrumentation({
  enabled: true,
});

const testSpanExporter = new InMemorySpanExporter();

export const testEffectOpenTelemetry = NodeSdk.layer(() => ({
  resource: {
    serviceName: "reintersect-backend",
  },
  spanProcessor: [new SimpleSpanProcessor(testSpanExporter)],
  instrumentations: [
    new IORedisInstrumentation(),
    getNodeAutoInstrumentations(),
    prismaInstrumentation,
  ],
}));
