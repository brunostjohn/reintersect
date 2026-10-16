import { describe, expect, it } from "@effect/vitest";
import { ALL_HANDS_TEAM_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { CircleChatSchedulingLive } from "#circleChat/schedulingLive";
import { startChatConversation } from "#circleChat/status/testFixtures";
import { ApplyConversationStatusEvent } from "#jobs/applyConversationStatusEvent";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { scheduleAppMessageFiled } from "./structureHooks";
import { seedEventInstall } from "./testFixtures";

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  CircleChatSchedulingLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
);

const withFlagOn = Effect.locally(MemoryFeatureGateOverride, true);

const scheduled = (jobId: string) =>
  Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
    Effect.map(Array.filter((job) => job.jobId === jobId)),
  );

const seedLiveApp = seedEventInstall({
  events: ["message.filed", "conversation.updated", "conversation.agreed"],
  scopes: ["conversations:read"],
});

type StatusEventInput = Parameters<typeof ApplyConversationStatusEvent.run>[0]["event"];

const runStatusEvent = (postId: string, event: StatusEventInput) =>
  ApplyConversationStatusEvent.run(
    { teamId: ALL_HANDS_TEAM_ID, postId, event, atMs: Date.now() + 60_000 },
    Option.none(),
  );

describe("message.filed scheduling", () => {
  it.effect("schedules one keyed job for the messages whose conversation changed", () =>
    Effect.gen(function* () {
      const changes = [
        { messageId: "filed", fromPostId: null, toPostId: "post-a" },
        { messageId: "stayed", fromPostId: "post-a", toPostId: "post-a" },
      ];

      yield* scheduleAppMessageFiled({
        key: "place-1",
        payload: { teamId: ALL_HANDS_TEAM_ID, filing: "machine", changes },
      });

      expect(yield* scheduled("emit-app-message-filed-events")).toEqual([]);

      yield* seedLiveApp;
      yield* scheduleAppMessageFiled({
        key: "place-2",
        payload: { teamId: ALL_HANDS_TEAM_ID, filing: "machine", changes },
      });

      expect(yield* scheduled("emit-app-message-filed-events")).toEqual([
        expect.objectContaining({
          idempotencyKey: "place-2",
          payload: { teamId: ALL_HANDS_TEAM_ID, filing: "machine", changes: [changes[0]] },
        }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("card change scheduling", () => {
  it.effect(
    "coalesces card updates per conversation and announces a machine agreement once",
    () =>
      Effect.gen(function* () {
        yield* seedLiveApp;

        const postId = yield* startChatConversation("let's get the pricing page out");

        yield* runStatusEvent(postId, {
          _tag: "CallAgreedItem",
          callId: "call-1",
          itemId: "item-1",
          statement: " Ship the pricing page on Thursday ",
        });

        const updates = yield* scheduled("emit-app-conversation-updated-events");
        const agreements = yield* scheduled("emit-app-conversation-agreed-events");

        expect(updates).toEqual([
          expect.objectContaining({
            payload: {
              teamId: ALL_HANDS_TEAM_ID,
              postId,
              baseline: {
                title: "let's get the pricing page out",
                line: null,
                phase: "discussing",
                label: null,
                waitingOn: [],
              },
            },
            options: expect.objectContaining({
              delay: 30_000,
              deduplication: { id: `app-conversation-updated:${postId}`, ttl: 29_000 },
            }),
          }),
        ]);
        expect(agreements).toEqual([
          expect.objectContaining({
            idempotencyKey: `${postId}-1`,
            payload: {
              teamId: ALL_HANDS_TEAM_ID,
              postId,
              statement: "Ship the pricing page on Thursday",
              sourceMessageIds: [],
              source: "machine",
              revision: 1,
            },
          }),
        ]);

        yield* runStatusEvent(postId, { _tag: "Run", runId: "run-1", state: "started" });

        expect(yield* scheduled("emit-app-conversation-updated-events")).toHaveLength(2);
        expect(yield* scheduled("emit-app-conversation-agreed-events")).toHaveLength(1);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
