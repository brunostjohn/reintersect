import type { Scope } from "@sentry/node";
import type { QueuedJob } from "./types";
import { NodeSdk } from "@effect/opentelemetry";
import * as OtelTracer from "@effect/opentelemetry/Tracer";
import { describe, expect, it } from "@effect/vitest";
import * as OtelApi from "@opentelemetry/api";
import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-node";
import { UnrecoverableError } from "bullmq";
import { Effect, Equal, Exit, Option, Ref, Schema } from "effect";
import { afterEach, test, vi } from "vitest";
import { createJobProcessor, processQueuedJob } from "./processor";
import { CurrentQueuedJob } from "./queuedJob";

const instrumentation = vi.hoisted(() => {
  const continueTrace = vi.fn((_context: unknown, callback: () => Promise<void>) => callback());
  const captureCheckIn = vi.fn(() => "check-in-1");
  const captureException = vi.fn();
  const scope = {
    setContext: vi.fn(),
    setTag: vi.fn(),
  };
  const withScope = vi.fn((callback: (scope: Pick<Scope, "setContext" | "setTag">) => void) =>
    callback(scope),
  );

  return {
    captureCheckIn,
    captureException,
    continueTrace,
    scope,
    withScope,
  };
});

vi.mock("@sentry/node", () => ({
  captureCheckIn: instrumentation.captureCheckIn,
  captureException: instrumentation.captureException,
  continueTrace: instrumentation.continueTrace,
  withScope: instrumentation.withScope,
}));

vi.mock("@/instrumentEnvironment", () => ({
  IS_DEPLOYED_ENVIRONMENT: true,
  IS_LOCAL_DEVELOPMENT: false,
}));

const TEST_PAYLOAD_FIELDS = { value: Schema.String };
const TEST_PAYLOAD_SCHEMA = Schema.Struct(TEST_PAYLOAD_FIELDS);
const WORKER_MAKE_SPAN_CONTEXT = {
  isRemote: false,
  spanId: "1111111111111111",
  traceFlags: OtelApi.TraceFlags.SAMPLED,
  traceId: "11111111111111111111111111111111",
};
type TestPayloadFields = typeof TEST_PAYLOAD_FIELDS;

class TestJobError extends Schema.TaggedError<TestJobError>()("TestJobError", {
  message: Schema.String,
}) {}

const queuedJob = (payload: unknown = { value: "hello" }): QueuedJob<TestPayloadFields> => {
  const job = {
    attemptsMade: 1,
    data: {
      id: "data-job-1",
      jobId: "test-job",
      mutationId: 1,
      payload,
      timestamp: Date.now(),
    },
    id: "bullmq-job-1",
    name: "test-job",
    opts: {},
    timestamp: Date.now(),
  } as QueuedJob<TestPayloadFields>;
  job.updateData = vi.fn((data) => {
    job.data = data;
    return Promise.resolve();
  });
  return job;
};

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

  it.effect("preserves the job failure when Sentry error capture defects", () =>
    Effect.gen(function* () {
      const expected = new TestJobError({ message: "retry me" });
      instrumentation.captureException.mockImplementationOnce(() => {
        throw new Error("Sentry unavailable");
      });

      const actual = yield* processQueuedJob({
        definitionId: "test-job",
        job: queuedJob(),
        payloadSchema: TEST_PAYLOAD_SCHEMA,
        run: () => Effect.fail(expected),
      }).pipe(Effect.flip);

      expect(Equal.equals(actual, expected)).toBe(true);
    }),
  );

  it.effect("records a failure only after BullMQ exhausts its attempts", () =>
    Effect.gen(function* () {
      const job = queuedJob();
      job.attemptsMade = 0;
      job.opts.attempts = 3;
      const onFinalFailure = vi.fn(() => Effect.void);
      const failure = new TestJobError({ message: "retry me" });

      yield* processQueuedJob({
        definitionId: "test-job",
        job,
        payloadSchema: TEST_PAYLOAD_SCHEMA,
        run: () => Effect.fail(failure),
        onFinalFailure,
      }).pipe(Effect.exit);

      expect(onFinalFailure).not.toHaveBeenCalled();

      job.attemptsMade = 2;
      yield* processQueuedJob({
        definitionId: "test-job",
        job,
        payloadSchema: TEST_PAYLOAD_SCHEMA,
        run: () => Effect.fail(failure),
        onFinalFailure,
      }).pipe(Effect.exit);

      expect(onFinalFailure).toHaveBeenCalledOnce();
      expect(onFinalFailure).toHaveBeenCalledWith(
        { value: "hello" },
        expect.objectContaining({ _tag: "Fail" }),
      );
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

      expect(run).toHaveBeenCalledWith({ value: "hello" }, Option.some(1));
    }),
  );

  it.effect("provides the BullMQ job id to the run as the current queued job", () =>
    Effect.gen(function* () {
      const seenJobId = yield* Ref.make(Option.none<string>());

      yield* processQueuedJob({
        definitionId: "test-job",
        job: queuedJob(),
        payloadSchema: TEST_PAYLOAD_SCHEMA,
        run: () =>
          Effect.serviceOption(CurrentQueuedJob).pipe(
            Effect.flatMap((current) =>
              Ref.set(
                seenJobId,
                Option.map(current, ({ id }) => id),
              ),
            ),
          ),
      });

      expect(Equal.equals(yield* Ref.get(seenJobId), Option.some("bullmq-job-1"))).toBe(true);
    }),
  );

  it.effect("reuses one cron check-in across a failed attempt and successful retry", () =>
    Effect.gen(function* () {
      const job = queuedJob();
      job.attemptsMade = 0;
      job.opts.attempts = 2;
      job.data.cron = {
        pattern: "0 21 * * *",
        schedulerId: "test-job-nightly",
        tz: "America/Los_Angeles",
      };
      const expected = new TestJobError({ message: "retry me" });

      yield* processQueuedJob({
        definitionId: "test-job",
        job,
        payloadSchema: TEST_PAYLOAD_SCHEMA,
        run: () => Effect.fail(expected),
      }).pipe(Effect.exit);

      job.attemptsMade = 1;
      yield* processQueuedJob({
        definitionId: "test-job",
        job,
        payloadSchema: TEST_PAYLOAD_SCHEMA,
        run: () => Effect.void,
      });

      expect(job.updateData).toHaveBeenCalledOnce();
      expect(job.data.cronCheckInId).toBe("check-in-1");
      expect(instrumentation.captureCheckIn).toHaveBeenCalledTimes(2);
      expect(instrumentation.captureCheckIn).toHaveBeenLastCalledWith({
        checkInId: "check-in-1",
        monitorSlug: "test-job-nightly",
        status: "ok",
      });
      expect(instrumentation.captureException).toHaveBeenCalledOnce();
      expect(instrumentation.scope.setContext).toHaveBeenCalledWith(
        "background_job",
        expect.objectContaining({ attemptNumber: 1, maxAttempts: 2 }),
      );
    }),
  );

  it.effect("closes a cron check-in when BullMQ will not retry the failure", () =>
    Effect.gen(function* () {
      const job = queuedJob();
      job.attemptsMade = 0;
      job.opts.attempts = 3;
      job.data.cron = {
        pattern: "0 21 * * *",
        schedulerId: "test-job-nightly",
        tz: "America/Los_Angeles",
      };

      yield* processQueuedJob({
        definitionId: "test-job",
        job,
        payloadSchema: TEST_PAYLOAD_SCHEMA,
        run: () => Effect.fail(new UnrecoverableError("do not retry")),
      }).pipe(Effect.exit);

      expect(instrumentation.captureCheckIn).toHaveBeenLastCalledWith({
        checkInId: "check-in-1",
        monitorSlug: "test-job-nightly",
        status: "error",
      });
    }),
  );

  it.effect("fails before running the job when its check-in ID cannot be persisted", () =>
    Effect.gen(function* () {
      const job = queuedJob();
      job.attemptsMade = 0;
      job.opts.attempts = 3;
      job.data.cron = {
        pattern: "0 21 * * *",
        schedulerId: "test-job-nightly",
        tz: "America/Los_Angeles",
      };
      job.updateData = vi.fn(() => Promise.reject(new Error("Redis unavailable")));
      const run = vi.fn(() => Effect.void);

      const exit = yield* processQueuedJob({
        definitionId: "test-job",
        job,
        payloadSchema: TEST_PAYLOAD_SCHEMA,
        run,
      }).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(run).not.toHaveBeenCalled();
      expect(job.updateData).toHaveBeenCalledOnce();
      expect(instrumentation.captureCheckIn).toHaveBeenLastCalledWith({
        checkInId: "check-in-1",
        monitorSlug: "test-job-nightly",
        status: "error",
      });
    }),
  );
});

describe("createJobProcessor", () => {
  test("rejects failed jobs and finalizes the Effect program", async () => {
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
  });

  test("nests the job tree under BullMQ's active process span", async () => {
    const axiomExporter = new InMemorySpanExporter();
    const sentryExporter = new InMemorySpanExporter();

    await Effect.gen(function* () {
      const runtime = yield* OtelTracer.withSpanContext(
        Effect.runtime<never>(),
        WORKER_MAKE_SPAN_CONTEXT,
      );
      const processor = createJobProcessor({
        definitionId: "test-job",
        processJob: () => Effect.void,
        runtime,
      });

      const bullmqProcessSpan = yield* Effect.sync(() =>
        OtelApi.trace.getTracer("bullmq-otel").startSpan("process background-jobs#job-{test-job}"),
      );

      yield* Effect.promise(() =>
        OtelApi.context.with(
          OtelApi.trace.setSpan(OtelApi.context.active(), bullmqProcessSpan),
          () => processor(queuedJob()),
        ),
      );
      yield* Effect.sync(() => bullmqProcessSpan.end());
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
      Effect.scoped,
      Effect.runPromise,
    );

    const axiomSpans = axiomExporter.getFinishedSpans();
    const sentrySpans = sentryExporter.getFinishedSpans();

    const bullmqProcess = axiomSpans.find(
      ({ name }) => name === "process background-jobs#job-{test-job}",
    );
    const root = axiomSpans.find(({ name }) => name === "worker.test-job.process");
    const run = axiomSpans.find(({ name }) => name === "worker.test-job.run");

    expect(root?.parentSpanContext?.spanId).toBe(bullmqProcess?.spanContext().spanId);
    expect(root?.spanContext().traceId).toBe(bullmqProcess?.spanContext().traceId);
    expect(root?.spanContext().traceId).not.toBe(WORKER_MAKE_SPAN_CONTEXT.traceId);
    expect(run?.parentSpanContext?.spanId).toBe(root?.spanContext().spanId);
    expect(run?.spanContext().traceId).toBe(root?.spanContext().traceId);
    expect(
      sentrySpans.map(({ name, parentSpanContext, spanContext }) => ({
        name,
        parentSpanId: parentSpanContext?.spanId,
        spanId: spanContext().spanId,
        traceId: spanContext().traceId,
      })),
    ).toEqual(
      axiomSpans.map(({ name, parentSpanContext, spanContext }) => ({
        name,
        parentSpanId: parentSpanContext?.spanId,
        spanId: spanContext().spanId,
        traceId: spanContext().traceId,
      })),
    );
    expect(instrumentation.continueTrace).not.toHaveBeenCalled();
  });
});
