import { describe, expect, it } from "@effect/vitest";
import { RedisClientService } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { NotificationsOnWorker } from "./notificationsOnWorker";

const queueMocks = vi.hoisted(() => {
  const addBulk = vi.fn(() => Promise.resolve([]));
  const Queue = vi.fn(function MockQueue() {
    return { addBulk };
  });

  return { addBulk, Queue };
});

vi.mock("bullmq", () => ({ Queue: queueMocks.Queue }));

const REDIS_TEST_LAYER = Layer.succeed(RedisClientService, {
  _tag: "@reintersect/backend/redis/RedisClientService",
  getConnection: {},
} as unknown as RedisClientService);

const NOTIFICATIONS_TEST_LAYER = NotificationsOnWorker.DefaultWithoutDependencies.pipe(
  Layer.provide(REDIS_TEST_LAYER),
);

describe("NotificationsOnWorker", () => {
  it.effect("omits producer trace context from every bulk notification", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsOnWorker;

      yield* notifications.addBulk([
        {
          data: {
            id: "data-1",
            jobId: "digest-job",
            notificationId: "digest-notification",
            payload: {},
            timestamp: 1,
          },
          name: "digest-job-member-1",
          opts: { delay: 300_000 },
        },
      ]);

      expect(queueMocks.addBulk).toHaveBeenCalledWith([
        expect.objectContaining({
          opts: { delay: 300_000, telemetry: { omitContext: true } },
        }),
      ]);
    }).pipe(Effect.provide(NOTIFICATIONS_TEST_LAYER)),
  );
});
