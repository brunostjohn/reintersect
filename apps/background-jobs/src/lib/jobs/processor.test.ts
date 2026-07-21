import type { QueuedJob } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Equal, Exit, Option, Ref, Schema } from "effect";
import { afterEach, test, vi } from "vitest";
import { createJobProcessor, processQueuedJob } from "./processor";

interface TestSpan {
  readonly end: () => unknown;
  readonly recordException: (error: unknown) => unknown;
  readonly setStatus: (status: unknown) => unknown;
}

const instrumentation = vi.hoisted(() => {
  const span = {
    end: vi.fn(),
    recordException: vi.fn(),
    setStatus: vi.fn(),
  };
  const continueTrace = vi.fn((_context: unknown, callback: () => Promise<void>) => callback());
  const startActiveSpan = vi.fn(
    (_name: string, _options: unknown, callback: (span: TestSpan) => Promise<void>) =>
      callback(span),
  );
  const startSpan = vi.fn((_options: unknown, callback: () => Promise<void>) => callback());

  return { continueTrace, span, startActiveSpan, startSpan };
});

vi.mock("@opentelemetry/api", () => ({
  SpanStatusCode: { ERROR: 2 },
  trace: {
    getTracer: () => ({ startActiveSpan: instrumentation.startActiveSpan }),
  },
}));

vi.mock("@sentry/node", () => ({
  continueTrace: instrumentation.continueTrace,
  startSpan: instrumentation.startSpan,
}));

const TEST_PAYLOAD_FIELDS = { value: Schema.String };
const TEST_PAYLOAD_SCHEMA = Schema.Struct(TEST_PAYLOAD_FIELDS);

type TestPayloadFields = typeof TEST_PAYLOAD_FIELDS;

class TestJobError extends Schema.TaggedError<TestJobError>()("TestJobError", {
  message: Schema.String,
}) {}

const queuedJob = (payload: unknown = { value: "hello" }): QueuedJob<TestPayloadFields> =>
  ({
    attemptsMade: 1,
    data: {
      id: "data-job-1",
      jobId: "test-job",
      mutationId: "mutation-1",
      payload,
      sentryBaggage: "baggage",
      sentryTrace: "trace",
      timestamp: Date.now(),
    },
    id: "bullmq-job-1",
    name: "test-job",
  }) as QueuedJob<TestPayloadFields>;

afterEach(() => {
  vi.clearAllMocks();
});

describe("processQueuedJob", () => {
  it.effect("preserves run failures and completes the run finalizer", () =>
    Effect.gen(function* () {
      const finalized = yield* Ref.make(false);
      const expected = new TestJobError({ message: "retry me" });
      const run = Effect.fn("test.worker.fail")(() =>
        Effect.fail(expected).pipe(Effect.ensuring(Ref.set(finalized, true))),
      );

      const actual = yield* processQueuedJob({
        definitionId: "test-job",
        job: queuedJob(),
        payloadSchema: TEST_PAYLOAD_SCHEMA,
        run,
      }).pipe(Effect.flip);

      expect(Equal.equals(actual, expected)).toBe(true);
      expect(yield* Ref.get(finalized)).toBe(true);
    }),
  );

  it.effect("fails invalid payloads before invoking the job", () =>
    Effect.gen(function* () {
      const run = vi.fn(() => Effect.void);
      const exit = yield* processQueuedJob({
        definitionId: "test-job",
        job: queuedJob({ value: 1 }),
        payloadSchema: TEST_PAYLOAD_SCHEMA,
        run,
      }).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(run).not.toHaveBeenCalled();
    }),
  );

  it.effect("passes decoded payloads and mutation IDs to successful jobs", () =>
    Effect.gen(function* () {
      const run = vi.fn(() => Effect.void);

      yield* processQueuedJob({
        definitionId: "test-job",
        job: queuedJob(),
        payloadSchema: TEST_PAYLOAD_SCHEMA,
        run,
      });

      expect(run).toHaveBeenCalledWith({ value: "hello" }, Option.some("mutation-1"));
    }),
  );
});

describe("createJobProcessor", () => {
  test("rejects failed jobs and finalizes both Effect and tracing scopes", async () => {
    const failure = new Error("retry me");
    const finalizeEffect = vi.fn();
    const runtime = Effect.runSync(Effect.runtime<never>());
    const processor = createJobProcessor({
      definitionId: "test-job",
      processJob: () => Effect.fail(failure).pipe(Effect.ensuring(Effect.sync(finalizeEffect))),
      runtime,
    });

    await expect(processor(queuedJob())).rejects.toThrow("retry me");

    expect(finalizeEffect).toHaveBeenCalledOnce();
    expect(instrumentation.span.recordException).toHaveBeenCalledOnce();
    expect(instrumentation.span.setStatus).toHaveBeenCalledWith({ code: 2 });
    expect(instrumentation.span.end).toHaveBeenCalledOnce();
  });

  test("resolves successful jobs while still ending the tracing span", async () => {
    const runtime = Effect.runSync(Effect.runtime<never>());
    const processor = createJobProcessor({
      definitionId: "test-job",
      processJob: () => Effect.void,
      runtime,
    });

    await expect(processor(queuedJob())).resolves.toBeUndefined();

    expect(instrumentation.span.recordException).not.toHaveBeenCalled();
    expect(instrumentation.span.setStatus).not.toHaveBeenCalled();
    expect(instrumentation.span.end).toHaveBeenCalledOnce();
    expect(instrumentation.continueTrace).toHaveBeenCalledWith(
      { baggage: "baggage", sentryTrace: "trace" },
      expect.any(Function),
    );
    expect(instrumentation.startSpan).toHaveBeenCalledWith(
      expect.objectContaining({ name: "background-jobs-consumer-run", op: "queue.process" }),
      expect.any(Function),
    );
  });
});
