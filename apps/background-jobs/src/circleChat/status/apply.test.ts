import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { ConfigProvider, Effect, Layer, Option } from "effect";
import { CircleChatSchedulingLive } from "#circleChat/schedulingLive";
import { scheduleStatusEventForPosts } from "#circleChat/status/schedule";
import { startChatConversation } from "#circleChat/status/testFixtures";
import { ApplyConversationStatusEvent } from "#jobs/applyConversationStatusEvent";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  CircleChatSchedulingLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
);

const withFlagOn = Effect.locally(MemoryFeatureGateOverride, true);

describe("apply-conversation-status-event", () => {
  it.effect(
    "moves a chat conversation to Doing once when a run starts",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const postId = yield* startChatConversation("let's get the pricing page out");
        const payload = {
          teamId: ALL_HANDS_TEAM_ID,
          postId,
          event: { _tag: "Run" as const, runId: "run-1", state: "started" as const },
          atMs: Date.now() + 60_000,
        };

        yield* ApplyConversationStatusEvent.run(payload, Option.none());
        yield* ApplyConversationStatusEvent.run(payload, Option.none());

        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });
        const changes = yield* db.conversationStatusChange.findMany({
          where: { postId, toPhase: "doing" },
          select: { source: true, fromPhase: true },
        });
        const captured = yield* posthog.getCapturedEvents;

        expect(card.phase).toBe("doing");
        expect(changes).toEqual([{ source: "machine", fromPhase: "discussing" }]);
        expect(
          captured.filter(({ event }) => event === "circle_chat_status_changed"),
        ).toMatchObject([
          {
            properties: expect.objectContaining({
              conversation_id: postId,
              from_phase: "discussing",
              to_phase: "doing",
              cause: "run_started",
            }),
          },
        ]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "applies nothing while structuring is shadow-only",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* startChatConversation("let's get the pricing page out");

        yield* ApplyConversationStatusEvent.run(
          {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            event: { _tag: "Run", runId: "run-1", state: "started" },
            atMs: Date.now() + 60_000,
          },
          Option.none(),
        ).pipe(
          Effect.withConfigProvider(
            ConfigProvider.fromMap(new Map([["STRUCTURING_VISIBILITY", "shadow"]])),
          ),
        );

        expect(
          (yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } })).phase,
        ).toBe("discussing");
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never reaches Decided without a published Decision",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* startChatConversation("let's get the pricing page out");

        yield* ApplyConversationStatusEvent.run(
          {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            event: { _tag: "DecisionPublished", decisionId: "decision-1" },
            atMs: Date.now() + 60_000,
          },
          Option.none(),
        );

        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });

        expect(card.phase).toBe("discussing");
        expect(
          yield* db.conversationStatusChange.count({ where: { postId, toPhase: "decided" } }),
        ).toBe(0);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules status events only for chat conversations, keyed so a reopened pull request counts again",
    () =>
      Effect.gen(function* () {
        const scheduled = yield* BackgroundJobsTest;

        const postId = yield* startChatConversation("let's get the pricing page out");

        const atMs = Date.now();
        const merged = {
          _tag: "PullRequest" as const,
          reference: "github:pr:acme/app#7",
          state: "merged" as const,
        };

        yield* scheduleStatusEventForPosts({ postIds: [postId, createId()], event: merged, atMs });
        yield* scheduleStatusEventForPosts({
          postIds: [postId],
          event: { ...merged, state: "open" },
          atMs: atMs + 1,
        });
        yield* scheduleStatusEventForPosts({ postIds: [postId], event: merged, atMs: atMs + 2 });

        const jobs = yield* scheduled.getScheduledJobs;

        expect(jobs.map(({ idempotencyKey }) => idempotencyKey)).toEqual([
          `${postId}-pr-github:pr:acme/app#7-merged-${atMs}`,
          `${postId}-pr-github:pr:acme/app#7-open-${atMs + 1}`,
          `${postId}-pr-github:pr:acme/app#7-merged-${atMs + 2}`,
        ]);
        expect(jobs[0]).toMatchObject({
          jobId: "apply-conversation-status-event",
          payload: expect.objectContaining({ teamId: ALL_HANDS_TEAM_ID, postId }),
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
