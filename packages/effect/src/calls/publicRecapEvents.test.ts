import type { PublicRecapStatusEvent } from "#types/publicRecap";
import { describe, expect, it } from "@effect/vitest";
import { Array, Chunk, Effect, Fiber, Layer, Queue, Ref, Stream, TestClock } from "effect";
import { observeRedisPublications, RedisTestLayer } from "#testFixtures/redis";
import {
  PUBLIC_RECAP_EVENTS_HEARTBEAT,
  PUBLIC_RECAP_EVENTS_MAX_DURATION,
  publicRecapStatusEvents,
  publicRecapStatusFrames,
  publishPublicRecapStatus,
} from "./publicRecapEvents";
import { PublicRecapQueries } from "./publicRecapQueries";

const CALL_ID = "call-public-recap-events";

const statusFrame = (processingStatus: PublicRecapStatusEvent["processingStatus"]) =>
  `event: status\ndata: ${JSON.stringify({ processingStatus })}\n\n`;

const queriesWithStatus = (processingStatus: string) =>
  Layer.succeed(PublicRecapQueries, {
    callProcessingStatus: () => Effect.succeed([{ processingStatus }]),
  } as never);

describe("public recap status frames", () => {
  it.effect("frames status events and adds a heartbeat every 20 seconds", () =>
    Effect.gen(function* () {
      const events = yield* Queue.unbounded<PublicRecapStatusEvent>();
      const frames = yield* Ref.make<ReadonlyArray<string>>([]);

      const fiber = yield* publicRecapStatusFrames(Stream.fromQueue(events)).pipe(
        Stream.runForEach((frame) => Ref.update(frames, Array.append(frame))),
        Effect.fork,
      );

      yield* Queue.offer(events, { processingStatus: "transcribing" });
      yield* TestClock.adjust(PUBLIC_RECAP_EVENTS_HEARTBEAT);
      yield* Queue.offer(events, { processingStatus: "summarizing" });
      yield* TestClock.adjust(PUBLIC_RECAP_EVENTS_HEARTBEAT);
      yield* Queue.shutdown(events);
      yield* Fiber.join(fiber);

      expect(yield* Ref.get(frames)).toStrictEqual([
        statusFrame("transcribing"),
        ": heartbeat\n\n",
        statusFrame("summarizing"),
        ": heartbeat\n\n",
      ]);
    }),
  );
});

describe("public recap status events", () => {
  it.effect("sends the current status, then each transition, and closes when ready", () =>
    Effect.gen(function* () {
      const received = yield* Queue.unbounded<PublicRecapStatusEvent>();
      const fiber = yield* publicRecapStatusEvents(CALL_ID).pipe(
        Stream.runForEach((event) => Queue.offer(received, event)),
        Effect.fork,
      );

      expect(yield* Queue.take(received)).toStrictEqual({ processingStatus: "transcribing" });

      yield* publishPublicRecapStatus({ callId: CALL_ID, processingStatus: "summarizing" });

      expect(yield* Queue.take(received)).toStrictEqual({ processingStatus: "summarizing" });

      yield* publishPublicRecapStatus({ callId: CALL_ID, processingStatus: "ready" });
      yield* Fiber.join(fiber);

      expect(Chunk.toReadonlyArray(yield* Queue.takeAll(received))).toStrictEqual([
        { processingStatus: "ready" },
      ]);
    }).pipe(Effect.provide(Layer.merge(RedisTestLayer, queriesWithStatus("pending")))),
  );

  it.effect("closes at once for a recap that is already ready", () =>
    Effect.gen(function* () {
      const events = yield* Stream.runCollect(publicRecapStatusEvents(CALL_ID));

      expect(Chunk.toReadonlyArray(events)).toStrictEqual([{ processingStatus: "ready" }]);
    }).pipe(Effect.provide(Layer.merge(RedisTestLayer, queriesWithStatus("ready")))),
  );

  it.effect("closes after ten minutes without a terminal status", () =>
    Effect.gen(function* () {
      const received = yield* Queue.unbounded<PublicRecapStatusEvent>();
      const fiber = yield* publicRecapStatusEvents(CALL_ID).pipe(
        Stream.runForEach((event) => Queue.offer(received, event)),
        Effect.fork,
      );

      expect(yield* Queue.take(received)).toStrictEqual({ processingStatus: "summarizing" });

      yield* TestClock.adjust(PUBLIC_RECAP_EVENTS_MAX_DURATION);
      yield* Fiber.join(fiber);
    }).pipe(Effect.provide(Layer.merge(RedisTestLayer, queriesWithStatus("summarizing")))),
  );

  it.effect("publishes a transition on the call's events channel", () =>
    Effect.gen(function* () {
      const { publications } = yield* observeRedisPublications({
        operation: publishPublicRecapStatus({ callId: CALL_ID, processingStatus: "failed" }),
      });

      expect(publications).toStrictEqual([
        {
          channel: `recap:events:${CALL_ID}`,
          message: JSON.stringify({ processingStatus: "failed" }),
        },
      ]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
