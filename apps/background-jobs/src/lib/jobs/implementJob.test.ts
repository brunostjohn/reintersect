import { describe, expect, it } from "@effect/vitest";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Layer, Schema } from "effect";
import { afterEach, vi } from "vitest";
import { defineJob } from "./defineJob";
import { implementJob } from "./implementJob";
import { LONG_RUNNING_JOB_STALL_OPTIONS, SHORT_JOB_STALL_OPTIONS } from "./stallOptions";

const bullmqMocks = vi.hoisted(() => {
  const close = vi.fn(() => Promise.resolve());
  const Queue = vi.fn(function MockQueue() {
    return {};
  });
  const Worker = vi.fn(function MockWorker() {
    return { close };
  });
  return { close, Queue, Worker };
});

vi.mock("bullmq", () => ({ Queue: bullmqMocks.Queue, Worker: bullmqMocks.Worker }));

const REDIS_TEST_LAYER = Layer.succeed(RedisClientService, {
  _tag: "@reintersect/backend/redis/RedisClientService",
  getConnection: {},
} as unknown as RedisClientService);

const TEST_PAYLOAD_SCHEMA = Schema.Struct({ value: Schema.String });
const TEST_RUN = Effect.fn("test.implementJob.run")(() => Effect.void);

afterEach(() => {
  vi.clearAllMocks();
});

describe("defineJob and implementJob", () => {
  it("puts a job on the short stall class by default", () => {
    const job = defineJob({ id: "short-job", payload: TEST_PAYLOAD_SCHEMA });

    expect(job.workerOptions).toMatchObject(SHORT_JOB_STALL_OPTIONS);
  });

  it("lets a job replace the short stall class", () => {
    const job = defineJob({
      id: "long-job",
      payload: TEST_PAYLOAD_SCHEMA,
      ...LONG_RUNNING_JOB_STALL_OPTIONS,
    });

    expect(job.workerOptions).toMatchObject(LONG_RUNNING_JOB_STALL_OPTIONS);
  });

  it("keeps the options a job already passed", () => {
    const job = defineJob({
      id: "concurrent-job",
      payload: TEST_PAYLOAD_SCHEMA,
      concurrency: 4,
    });

    expect(job.workerOptions).toMatchObject({ ...SHORT_JOB_STALL_OPTIONS, concurrency: 4 });
  });

  it.effect("builds the BullMQ worker with the resolved stall options", () =>
    Effect.gen(function* () {
      const definition = defineJob({
        id: "layer-job",
        payload: TEST_PAYLOAD_SCHEMA,
        ...LONG_RUNNING_JOB_STALL_OPTIONS,
      });
      const job = implementJob(definition, { run: TEST_RUN });

      yield* Layer.build(job.layer).pipe(Effect.provide(REDIS_TEST_LAYER), Effect.scoped);

      expect(bullmqMocks.Worker).toHaveBeenCalledWith(
        "background-jobs#job-{layer-job}",
        expect.any(Function),
        expect.objectContaining(LONG_RUNNING_JOB_STALL_OPTIONS),
      );
    }),
  );
});
