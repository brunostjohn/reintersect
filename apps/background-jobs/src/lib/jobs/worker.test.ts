import { describe, expect, it } from "@effect/vitest";
import { RedisClientService } from "@reintersect/effect/services";
import { Effect, Layer, Schema } from "effect";
import { afterEach, vi } from "vitest";
import { makeJobWorker } from "./worker";

const workerMocks = vi.hoisted(() => {
  const close = vi.fn(() => Promise.resolve());
  const Worker = vi.fn(function MockWorker() {
    return { close };
  });
  const BullMQOtel = vi.fn(function MockBullMQOtel() {
    return {};
  });

  return { BullMQOtel, close, Worker };
});

vi.mock("bullmq", () => ({ Worker: workerMocks.Worker }));
vi.mock("bullmq-otel", () => ({ BullMQOtel: workerMocks.BullMQOtel }));

const REDIS_TEST_LAYER = Layer.succeed(RedisClientService, {
  _tag: "@reintersect/backend/redis/RedisClientService",
  getConnection: {},
} as unknown as RedisClientService);

const TEST_PAYLOAD_SCHEMA = Schema.Struct({ value: Schema.String });

const acquireTestWorker = makeJobWorker({
  id: "test-job",
  payload: TEST_PAYLOAD_SCHEMA,
  run: Effect.fn("test.worker.run")(() => Effect.void),
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("makeJobWorker", () => {
  it.effect("closes the BullMQ worker when its Effect scope closes", () =>
    Effect.gen(function* () {
      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* acquireTestWorker.pipe(Effect.provide(REDIS_TEST_LAYER));

          expect(workerMocks.close).not.toHaveBeenCalled();
        }),
      );

      expect(workerMocks.Worker).toHaveBeenCalledWith(
        "background-jobs#job-{test-job}",
        expect.any(Function),
        expect.objectContaining({
          concurrency: 10,
          removeOnComplete: { count: 1000 },
          removeOnFail: { count: 5000 },
        }),
      );
      expect(workerMocks.close).toHaveBeenCalledOnce();
    }),
  );

  it.effect("models worker construction failures without running a finalizer", () =>
    Effect.gen(function* () {
      workerMocks.Worker.mockImplementationOnce(function UnavailableWorker() {
        throw new Error("worker unavailable");
      });

      const error = yield* acquireTestWorker.pipe(
        Effect.provide(REDIS_TEST_LAYER),
        Effect.scoped,
        Effect.flip,
      );

      expect(error._tag).toBe("CreateWorkerError");
      expect(workerMocks.close).not.toHaveBeenCalled();
    }),
  );
});
