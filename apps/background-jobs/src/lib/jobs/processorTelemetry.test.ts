import type { QueuedJob } from "./types";
import { NodeSdk } from "@effect/opentelemetry";
import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-node";
import { CurrentProduct } from "@reintersect/effect/product";
import { Effect, FiberRef, Schema } from "effect";
import { describe, expect, test } from "vitest";
import { createJobProcessor } from "./processor";

const TEST_PAYLOAD_FIELDS = { value: Schema.String };
const ENQUEUE_SPAN_CONTEXT = {
  sampled: true,
  spanId: "2222222222222222",
  traceId: "22222222222222222222222222222222",
};

type TestPayloadFields = typeof TEST_PAYLOAD_FIELDS;

const queuedJob = {
  attemptsMade: 0,
  data: {
    id: "data-job-1",
    jobId: "test-job",
    payload: { value: "hello" },
    timestamp: Date.now(),
    traceContext: ENQUEUE_SPAN_CONTEXT,
  },
  id: "bullmq-job-1",
  name: "test-job",
  opts: {},
  timestamp: Date.now(),
} as QueuedJob<TestPayloadFields>;

describe("job processor telemetry", () => {
  test("restores persisted origin for each job instead of inheriting the worker product", async () => {
    const products: string[] = [];
    await Effect.gen(function* () {
      const runtime = yield* Effect.runtime<never>();
      const processor = createJobProcessor({
        definitionId: "test-job",
        processJob: () =>
          FiberRef.get(CurrentProduct).pipe(
            Effect.tap((product) => Effect.sync(() => products.push(product))),
            Effect.asVoid,
          ),
        runtime,
      });
      yield* Effect.promise(() =>
        processor({
          ...queuedJob,
          data: { ...queuedJob.data, product: "mobile" },
        } as QueuedJob<TestPayloadFields>),
      );
      yield* Effect.promise(() => processor(queuedJob));
    }).pipe(Effect.locally(CurrentProduct, "web"), Effect.runPromise);
    expect(products).toEqual(["mobile", "unknown"]);
  });

  test("exports an Effect span link to the enqueue span", async () => {
    const axiomExporter = new InMemorySpanExporter();
    const sentryExporter = new InMemorySpanExporter();

    await Effect.gen(function* () {
      const runtime = yield* Effect.runtime<never>();
      const processor = createJobProcessor({
        definitionId: "test-job",
        processJob: () => Effect.void,
        runtime,
      });

      yield* Effect.promise(() => processor(queuedJob));

      const processSpan = axiomExporter
        .getFinishedSpans()
        .find(({ name }) => name === "worker.test-job.process");
      const sentryProcessSpan = sentryExporter
        .getFinishedSpans()
        .find(({ name }) => name === "worker.test-job.process");

      expect(processSpan?.links).toEqual([
        expect.objectContaining({
          context: expect.objectContaining({
            spanId: ENQUEUE_SPAN_CONTEXT.spanId,
            traceId: ENQUEUE_SPAN_CONTEXT.traceId,
          }),
        }),
      ]);
      expect(sentryProcessSpan?.spanContext()).toEqual(processSpan?.spanContext());
      expect(sentryProcessSpan?.links).toEqual(processSpan?.links);
    }).pipe(
      Effect.provide(
        NodeSdk.layer(() => ({
          resource: { serviceName: "background-jobs-test" },
          spanProcessor: [
            new SimpleSpanProcessor(axiomExporter),
            new SimpleSpanProcessor(sentryExporter),
          ],
        })),
      ),
      Effect.withTracerEnabled(true),
      Effect.scoped,
      Effect.runPromise,
    );
  });
});
