import { describe, expect, it } from "@effect/vitest";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { Notifications } from "./notifications";

const queueMocks = vi.hoisted(() => {
  const add = vi.fn(() => Promise.resolve({}));
  const Queue = vi.fn(function MockQueue() {
    return { add };
  });

  return { add, Queue };
});

vi.mock("bullmq", () => ({ Queue: queueMocks.Queue }));

const REDIS_TEST_LAYER = Layer.succeed(RedisClientService, {
  _tag: "@reintersect/backend/redis/RedisClientService",
  getConnection: {},
} as unknown as RedisClientService);

const NOTIFICATIONS_TEST_LAYER = Notifications.DefaultWithoutDependencies.pipe(
  Layer.provide(REDIS_TEST_LAYER),
);

describe("Notifications", () => {
  it.effect("records the enqueue span on the notification while omitting producer context", () =>
    Effect.gen(function* () {
      const notify = yield* Notifications;

      const enqueue = Effect.fn("notifications.add.test")(function* () {
        yield* notify("new-direct-message", {
          idempotencyKey: "message-1",
          payload: { messageId: "message-1" },
        });

        return yield* Effect.currentSpan;
      });
      const callerSpan = yield* enqueue();

      expect(queueMocks.add).toHaveBeenLastCalledWith(
        "new-direct-message-message-1",
        expect.objectContaining({
          traceContext: {
            sampled: expect.any(Boolean),
            spanId: expect.stringMatching(/^[0-9a-f]{16}$/u),
            traceId: callerSpan.traceId,
          },
        }),
        expect.objectContaining({ telemetry: { omitContext: true } }),
      );
    }).pipe(Effect.provide(NOTIFICATIONS_TEST_LAYER)),
  );
});
