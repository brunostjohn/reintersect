import * as OtelApi from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
  InMemorySpanExporter,
  NodeTracerProvider,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-node";
import { SentrySpanProcessor } from "@sentry/opentelemetry";
import { SpanKind, Worker } from "bullmq";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { createWorkerTelemetry } from "./workerTelemetry";
import { runInRootTraceContext } from "./workerTraceContext";

const exporter = new InMemorySpanExporter();
const provider = new NodeTracerProvider({
  spanProcessors: [new SentrySpanProcessor(), new SimpleSpanProcessor(exporter)],
});

const makeWorker = (name: string) => {
  const moveStalledJobsToWait = vi.fn<() => Promise<string[]>>().mockResolvedValue([]);
  const worker: Worker = Object.assign(Object.create(Worker.prototype), {
    name,
    id: "worker-telemetry-test",
    opts: { stalledInterval: 30_000, telemetry: createWorkerTelemetry("worker-telemetry-test") },
    scripts: { moveStalledJobsToWait },
  });

  return { worker, moveStalledJobsToWait };
};

beforeAll(() => {
  provider.register({ contextManager: new AsyncLocalStorageContextManager() });
});

afterEach(() => {
  vi.useRealTimers();
  exporter.reset();
});

afterAll(async () => {
  await provider.shutdown();
  OtelApi.context.disable();
  OtelApi.trace.disable();
});

describe("BullMQ housekeeping trace lifetimes", () => {
  test("preserves the active parent and child spans for finite operations", async () => {
    const tracer = OtelApi.trace.getTracer("worker-telemetry-test");
    const { worker } = makeWorker("finite-operation-test");

    await tracer.startActiveSpan("request", async (requestSpan) => {
      try {
        await worker.trace(SpanKind.CONSUMER, "process", worker.name, async () => {
          await Promise.resolve();
          tracer.startSpan("job.effect").end();
        });
      } finally {
        requestSpan.end();
      }
    });

    const spans = exporter.getFinishedSpans();
    const parent = spans.find((span) => span.name === "request");
    const consumer = spans.find((span) => span.name === `process ${worker.name}`);
    const child = spans.find((span) => span.name === "job.effect");

    expect(parent).toBeDefined();
    expect(consumer).toBeDefined();
    expect(child).toBeDefined();
    expect(consumer?.parentSpanContext?.spanId).toBe(parent?.spanContext().spanId);
    expect(child?.parentSpanContext?.spanId).toBe(consumer?.spanContext().spanId);
  });

  test.each(["background-jobs#job-{test}", "background-jobs#{notifications}"])(
    "does not retain finished checks under the startup span for %s",
    async (name) => {
      vi.useFakeTimers();

      const { worker, moveStalledJobsToWait } = makeWorker(name);

      try {
        await runInRootTraceContext(() => worker.startStalledCheckTimer());
        await vi.advanceTimersByTimeAsync(30_000 * 100);

        const spans = exporter.getFinishedSpans();
        const startup = spans.find((span) => span.name === `startStalledCheckTimer ${name}`);
        const checks = spans.filter((span) => span.name === `moveStalledJobsToWait ${name}`);

        expect(moveStalledJobsToWait).toHaveBeenCalledTimes(101);
        expect(checks).toHaveLength(101);
        expect(startup).toBeDefined();
        expect(Object.hasOwn(startup ?? {}, "_sentryChildSpans")).toBe(false);
        expect(checks.every((span) => span.parentSpanContext === undefined)).toBe(true);
        expect(new Set(checks.map((span) => span.spanContext().traceId)).size).toBe(101);
      } finally {
        await worker.pause(true);
      }
    },
  );

  test("continues checking after a command failure and stops when paused", async () => {
    vi.useFakeTimers();

    const { worker, moveStalledJobsToWait } = makeWorker("checker-failure-test");
    const failure = new Error("stalled check failed");
    const onError = vi.fn();
    moveStalledJobsToWait.mockRejectedValueOnce(failure);
    worker.on("error", onError);

    try {
      await runInRootTraceContext(() => worker.startStalledCheckTimer());
      await vi.advanceTimersByTimeAsync(60_000);

      expect(onError).toHaveBeenCalledWith(failure);
      expect(moveStalledJobsToWait).toHaveBeenCalledTimes(2);

      await worker.pause(true);
      await vi.advanceTimersByTimeAsync(90_000);

      expect(moveStalledJobsToWait).toHaveBeenCalledTimes(2);
    } finally {
      await worker.pause(true);
    }
  });
});
