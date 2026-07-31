import * as OtelApi from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
  InMemorySpanExporter,
  NodeTracerProvider,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-node";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { runInRootTraceContext } from "./workerTraceContext";

const exporter = new InMemorySpanExporter();
const provider = new NodeTracerProvider({
  spanProcessors: [new SimpleSpanProcessor(exporter)],
});
const contextManager = new AsyncLocalStorageContextManager();

beforeAll(() => {
  provider.register({ contextManager });
});

afterAll(async () => {
  await provider.shutdown();
  OtelApi.context.disable();
  OtelApi.trace.disable();
});

describe("runInRootTraceContext", () => {
  test("gives asynchronous worker deliveries independent traces", async () => {
    const tracer = OtelApi.trace.getTracer("worker-trace-context-test");
    const acquisitionSpan = tracer.startSpan("worker.acquire");
    const startDelivery = (name: string) =>
      runInRootTraceContext(
        () =>
          new Promise<void>((resolve) => {
            setTimeout(() => {
              const deliverySpan = tracer.startSpan(name);
              deliverySpan.end();
              resolve();
            }, 0);
          }),
      );

    await OtelApi.context.with(
      OtelApi.trace.setSpan(OtelApi.context.active(), acquisitionSpan),
      async () =>
        await Promise.all([startDelivery("worker.process.1"), startDelivery("worker.process.2")]),
    );
    acquisitionSpan.end();
    await provider.forceFlush();

    const spans = exporter.getFinishedSpans();
    const acquisition = spans.find(({ name }) => name === "worker.acquire");
    const firstDelivery = spans.find(({ name }) => name === "worker.process.1");
    const secondDelivery = spans.find(({ name }) => name === "worker.process.2");

    expect(acquisition).toBeDefined();
    expect(firstDelivery?.parentSpanContext).toBeUndefined();
    expect(secondDelivery?.parentSpanContext).toBeUndefined();
    expect(firstDelivery?.spanContext().traceId).not.toBe(acquisition?.spanContext().traceId);
    expect(secondDelivery?.spanContext().traceId).not.toBe(firstDelivery?.spanContext().traceId);
  });
});
