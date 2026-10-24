import { describe, expect, it } from "@effect/vitest";
import { StructuringSchedulingLive } from "@reintersect/background-jobs";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { createUlid } from "@reintersect/database/ulid";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Array, Effect, Layer } from "effect";
import {
  CircleChatStructuringSchedulerLive,
  scheduleCircleChatStructuring,
} from "#circleChat/scheduling";

const testLayer = CircleChatStructuringSchedulerLive.pipe(
  Layer.provide(StructuringSchedulingLive),
  Layer.provideMerge(Layer.merge(BackgroundJobsTestLayer, RedisTestLayer)),
);

const scheduledKeys = Effect.flatMap(
  BackgroundJobsTest,
  ({ getScheduledJobs }) => getScheduledJobs,
).pipe(Effect.map(Array.map(({ jobId, idempotencyKey }) => ({ jobId, idempotencyKey }))));

describe("CircleChatStructuringScheduler", () => {
  it.effect(
    "advances the place, batch, small talk memory and ambient windows for a message left pending",
    () =>
      Effect.gen(function* () {
        yield* scheduleCircleChatStructuring({
          teamId: "team-1",
          unfiledMessageIds: ["message-1"],
          conversationIds: [],
          activity: { id: createUlid(1000), occurredAt: 1000 },
        });

        expect(yield* scheduledKeys).toEqual([
          { jobId: "structure-chat-place", idempotencyKey: "team-1-1600" },
          { jobId: "structure-chat-batch", idempotencyKey: "team-1-21000" },
          {
            jobId: "extract-circle-chat-smalltalk-memory",
            idempotencyKey: "extract-circle-chat-smalltalk-memory:team-1-3601000",
          },
          { jobId: "circle-agent-ambient", idempotencyKey: "circle-agent-ambient:team-1-31000" },
        ]);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("advances only the small talk memory window when an unfiled edit rewinds it", () =>
    Effect.gen(function* () {
      yield* scheduleCircleChatStructuring({
        teamId: "team-1",
        unfiledMessageIds: [],
        conversationIds: [],
        activity: { id: createUlid(1000), occurredAt: 1000 },
        smalltalkRewindEntryId: createUlid(500),
      });

      expect(yield* scheduledKeys).toEqual([
        {
          jobId: "extract-circle-chat-smalltalk-memory",
          idempotencyKey: "extract-circle-chat-smalltalk-memory:team-1-3601000",
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("rechecks an edited message under its edit key, straight away", () =>
    Effect.gen(function* () {
      yield* scheduleCircleChatStructuring({
        teamId: "team-1",
        unfiledMessageIds: [],
        conversationIds: [],
        activity: { id: createUlid(1000), occurredAt: 1000 },
        recheck: { placeRequestKey: "edit-message-1-1000", messageIds: ["message-1"] },
      });

      expect(yield* scheduledKeys).toEqual([
        { jobId: "structure-chat-recheck", idempotencyKey: "edit-message-1-1000" },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("advances the card window of a conversation a message was filed into", () =>
    Effect.gen(function* () {
      yield* scheduleCircleChatStructuring({
        teamId: "team-1",
        unfiledMessageIds: [],
        conversationIds: ["post-1", "post-1"],
        activity: { id: createUlid(1000), occurredAt: 1000 },
      });

      expect(yield* scheduledKeys).toEqual([
        { jobId: "refresh-conversation-card", idempotencyKey: "post-1-16000" },
        { jobId: "refresh-conversation-card", idempotencyKey: "post-1-1300-state" },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "advances the circle's promise and ambient lanes for a message sent straight into a conversation",
    () =>
      Effect.gen(function* () {
        yield* scheduleCircleChatStructuring({
          teamId: "team-1",
          unfiledMessageIds: [],
          filedMessageIds: ["message-1"],
          conversationIds: ["post-1"],
          activity: { id: createUlid(1000), occurredAt: 1000 },
        });

        expect(yield* scheduledKeys).toEqual([
          { jobId: "refresh-conversation-card", idempotencyKey: "post-1-16000" },
          { jobId: "refresh-conversation-card", idempotencyKey: "post-1-1300-state" },
          {
            jobId: "extract-circle-chat-promises",
            idempotencyKey: "extract-circle-chat-promises:team-1-2000",
          },
          { jobId: "circle-agent-ambient", idempotencyKey: "circle-agent-ambient:team-1-31000" },
        ]);
      }).pipe(Effect.provide(testLayer)),
  );
});
