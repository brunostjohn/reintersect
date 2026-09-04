import type { QueuedNotificationJob } from "./notificationWorker";
import { NodeSdk } from "@effect/opentelemetry";
import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-node";
import { CurrentProduct } from "@reintersect/effect/product";
import { Effect, FiberRef, Ref } from "effect";
import { describe, expect, test } from "vitest";
import { createNotificationProcessor } from "./notificationWorker";

const ENQUEUE_SPAN_CONTEXT = {
  sampled: true,
  spanId: "3333333333333333",
  traceId: "33333333333333333333333333333333",
};

const queuedNotification = (traceContext?: unknown) =>
  ({
    attemptsMade: 0,
    data: {
      id: "notification-1",
      jobId: "reply-created",
      notificationId: "reply-created",
      payload: { value: "hello" },
      timestamp: Date.now(),
      traceContext,
    },
    id: "bullmq-notification-1",
    name: "reply-created",
    opts: {},
    timestamp: Date.now(),
  }) as QueuedNotificationJob;

const runProcessor = async (job: QueuedNotificationJob, exporter: InMemorySpanExporter) =>
  await Effect.gen(function* () {
    const runtime = yield* Effect.runtime<never>();
    const processor = createNotificationProcessor(runtime, () => Effect.void);

    yield* Effect.promise(() => processor(job));

    return exporter.getFinishedSpans().find(({ name }) => name === "worker.notification.process");
  }).pipe(
    Effect.provide(
      NodeSdk.layer(() => ({
        resource: { serviceName: "background-jobs-notifications-test" },
        spanProcessor: [new SimpleSpanProcessor(exporter)],
      })),
    ),
    Effect.withTracerEnabled(true),
    Effect.scoped,
    Effect.runPromise,
  );

describe("notification processor telemetry", () => {
  test("exports an Effect span link to the enqueue span", async () => {
    const processSpan = await runProcessor(
      queuedNotification(ENQUEUE_SPAN_CONTEXT),
      new InMemorySpanExporter(),
    );

    expect(processSpan?.links).toEqual([
      expect.objectContaining({
        context: expect.objectContaining({
          spanId: ENQUEUE_SPAN_CONTEXT.spanId,
          traceId: ENQUEUE_SPAN_CONTEXT.traceId,
        }),
      }),
    ]);
  });

  test("keeps the delivery span unlinked when the queue carries no trace metadata", async () => {
    const processSpan = await runProcessor(queuedNotification(), new InMemorySpanExporter());

    expect(processSpan?.links).toEqual([]);
  });
});

test("isolates the initiating product across concurrent notification jobs", async () => {
  await Effect.gen(function* () {
    const seen = yield* Ref.make<ReadonlyArray<string>>([]);
    const runtime = yield* Effect.runtime<never>();

    const processor = createNotificationProcessor(runtime, (job) =>
      Effect.gen(function* () {
        yield* Effect.yieldNow();
        const product = yield* FiberRef.get(CurrentProduct);
        yield* Ref.update(seen, (values) => [...values, `${job.data.id}:${product}`]);
      }),
    );
    const web = queuedNotification();
    const mcp = queuedNotification();
    yield* Effect.promise(() =>
      Promise.all([
        processor({
          ...web,
          data: { ...web.data, id: "web", product: "web" },
        } as QueuedNotificationJob),
        processor({
          ...mcp,
          data: { ...mcp.data, id: "mcp", product: "mcp" },
        } as QueuedNotificationJob),
        processor(queuedNotification()),
      ]),
    );
    expect(yield* Ref.get(seen)).toEqual(
      expect.arrayContaining(["web:web", "mcp:mcp", "notification-1:unknown"]),
    );
    expect(yield* FiberRef.get(CurrentProduct)).toBe("unknown");
  }).pipe(Effect.runPromise);
});
