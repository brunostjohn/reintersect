import type { CallSummary } from "@reintersect/calls";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { seedCall } from "#calls/callTestFixtures";
import { scheduleCallTopics } from "#circleChat/callTopics/schedule";
import { structureCallTopics } from "#circleChat/callTopics/structure";
import { DormantCardSearch } from "#circleChat/load/retrieval";
import { CircleChatSchedulingLive } from "#circleChat/schedulingLive";
import { startChatConversation } from "#circleChat/status/testFixtures";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const SUMMARY_AT = Date.parse("2026-10-10T10:20:00.000Z");

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Pricing page ships Friday",
  overview: { text: "The circle agreed the pricing page date.", cites: ["s1"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [],
  topics: [
    {
      title: "Pricing page launch",
      purpose: "decide",
      items: [
        { _tag: "agreement", text: "The pricing page ships on Friday.", cites: ["s1"] },
        { _tag: "point", text: "Copy is ready.", details: [], cites: ["s2"] },
      ],
    },
    {
      title: "Rollout plan",
      purpose: "sync",
      items: [
        { _tag: "point", text: "Roll out to design partners first.", details: [], cites: ["s3"] },
      ],
    },
  ],
};

const searchLayer = (matchedPostId: () => string) =>
  Layer.succeed(
    DormantCardSearch,
    new DormantCardSearch({
      search: () =>
        Effect.sync(() => [
          { messageId: "topic-0", postId: matchedPostId(), score: 0.93 },
          { messageId: "topic-1", postId: matchedPostId(), score: 0.41 },
        ]),
    }),
  );

const matched = { postId: "" };

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  CircleChatSchedulingLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
  searchLayer(() => matched.postId),
);

const withFlagOn = Effect.locally(MemoryFeatureGateOverride, true);

const summarizedCall = Effect.gen(function* () {
  const db = yield* PrismaService;

  const callId = createId();

  yield* seedCall({ callId, processingStatus: "ready" });
  yield* db.call.update({
    where: { id: callId },
    data: { summary: SUMMARY, summaryTranscriptVersion: 0, summaryAt: new Date(SUMMARY_AT) },
  });

  return callId;
});

describe("structureCallTopics", () => {
  it.effect(
    "attaches a matching topic, starts a conversation for the rest and flips agreed items",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduled = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        matched.postId = yield* startChatConversation("when does the pricing page ship?");

        const callId = yield* summarizedCall;
        const payload = { teamId: ALL_HANDS_TEAM_ID, callId, transcriptVersion: 0 };

        const first = yield* structureCallTopics(payload);
        const second = yield* structureCallTopics(payload);

        const events = yield* db.teamMessageBoardPostEvent.findMany({
          where: { callId, kind: "callTopic" },
          select: { rootPostId: true, callTopicIndex: true },
          orderBy: { callTopicIndex: "asc" },
        });
        const started = events[1]?.rootPostId ?? "";
        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: started } });
        const jobs = yield* scheduled.getScheduledJobs;
        const captured = yield* posthog.getCapturedEvents;

        expect(first).toEqual({ topics: 2, created: 1 });
        expect(second).toEqual({ topics: 2, created: 0 });
        expect(events).toEqual([
          { rootPostId: matched.postId, callTopicIndex: 0 },
          { rootPostId: started, callTopicIndex: 1 },
        ]);
        expect(card).toMatchObject({ titleText: "Rollout plan", titleSource: "machine" });
        expect(
          jobs.filter(({ jobId }) => jobId === "apply-conversation-status-event"),
        ).toMatchObject([
          {
            idempotencyKey: `${matched.postId}-call-${callId}-t0-0-0`,
            payload: {
              postId: matched.postId,
              atMs: SUMMARY_AT,
              event: {
                _tag: "CallAgreedItem",
                callId,
                itemId: "t0-0-0",
                statement: "The pricing page ships on Friday.",
              },
            },
          },
          { idempotencyKey: `${matched.postId}-call-${callId}-t0-0-0` },
        ]);
        expect(
          captured.filter(({ event }) => event === "circle_chat_conversation_started"),
        ).toMatchObject([
          {
            properties: expect.objectContaining({ conversation_id: started, pass: "call_topics" }),
          },
        ]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules the job once a chat circle's call summary is ready",
    () =>
      Effect.gen(function* () {
        const scheduled = yield* BackgroundJobsTest;

        yield* scheduleCallTopics({
          teamId: ALL_HANDS_TEAM_ID,
          callId: "call-1",
          transcriptVersion: 2,
        });

        expect(yield* scheduled.getScheduledJobs).toEqual([
          expect.objectContaining({
            jobId: "structure-call-topics",
            idempotencyKey: "call-1-2",
            payload: { teamId: ALL_HANDS_TEAM_ID, callId: "call-1", transcriptVersion: 2 },
          }),
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
