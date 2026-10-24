import type { StatusChangeNotificationRequest } from "#notifications/circleChat/types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { AiObservabilityTestLayer } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_CTX, createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option, Schema } from "effect";
import { CircleChatSchedulingLive } from "#circleChat/schedulingLive";
import { ConversationStatusEventPayload } from "#circleChat/status/schema";
import { startChatConversation } from "#circleChat/status/testFixtures";
import { deliverPublishedDecision } from "#decisions/publication";
import { ApplyConversationStatusEvent } from "#jobs/applyConversationStatusEvent";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { CircleChatNotificationScheduling } from "#notifications/circleChat/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { NotificationsTestLayer } from "#testFixtures/notifications";

const notified: StatusChangeNotificationRequest[] = [];

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  CircleChatSchedulingLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
  NotificationsTestLayer,
  AiObservabilityTestLayer,
  MemorySchedulingNoop,
  Layer.succeed(SearchSyncScheduler, {
    scheduleAgentConversationMessagesSync: () => Effect.void,
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: () => Effect.void,
    scheduleMemoriesSync: () => Effect.void,
    scheduleAssetSync: () => Effect.void,
    scheduleCallTranscriptSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
  }),
  Layer.succeed(CircleChatNotificationScheduling, {
    statusChanged: (request) => Effect.sync(() => notified.push(request)),
    flushLoopDigest: () => Effect.void,
  }),
);

const publishDecision = Effect.fn("test.publishDecision")(function* (postId: string) {
  const db = yield* PrismaService;

  const decisionRunId = createId();
  const decisionId = createId();

  yield* db.teamMessageBoardPostDecisionRun.create({
    data: {
      id: decisionRunId,
      postId,
      requestedByMemberId: BRUNO_CTX.memberId,
      status: "publishing",
      resultDecisionId: decisionId,
      privateData: { create: { pipelineVersion: "test" } },
    },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: decisionId,
      postId,
      sourceRunId: decisionRunId,
      titleText: "Ship the pricing page on Friday",
      document: textDocument("Ship the pricing page on Friday."),
      summaryText: "Ship the pricing page on Friday.",
    },
  });
  yield* db.teamMessageBoardPost.update({
    where: { id: postId },
    data: { currentDecisionId: decisionId, latestDecisionRunId: decisionRunId },
  });

  return { decisionId, decisionRunId };
});

describe("Decision publish to Decided", () => {
  it.effect(
    "schedules the Decided status for a chat conversation and tells the loop digest",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduled = yield* BackgroundJobsTest;

        const postId = yield* startChatConversation("which day does the pricing page ship?");
        const { decisionId, decisionRunId } = yield* publishDecision(postId);

        yield* deliverPublishedDecision({
          decisionId,
          decisionRunId,
          postId,
          requestedByMemberId: BRUNO_CTX.memberId,
        });

        const jobs = (yield* scheduled.getScheduledJobs).filter(
          ({ jobId }) => jobId === "apply-conversation-status-event",
        );

        expect(jobs).toMatchObject([
          {
            idempotencyKey: `${postId}-decision-${decisionId}`,
            payload: {
              teamId: ALL_HANDS_TEAM_ID,
              postId,
              event: { _tag: "DecisionPublished", decisionId },
            },
          },
        ]);

        const [job] = jobs;

        yield* Effect.transposeMapOption(Option.fromNullable(job), ({ payload }) =>
          Schema.decodeUnknown(ConversationStatusEventPayload)(payload).pipe(
            Effect.andThen((decoded) => ApplyConversationStatusEvent.run(decoded, Option.none())),
          ),
        );

        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });
        const change = yield* db.conversationStatusChange.findFirstOrThrow({
          where: { postId, toPhase: "decided" },
          select: { id: true },
        });

        expect(card.phase).toBe("decided");
        expect(notified).toContainEqual({ teamId: ALL_HANDS_TEAM_ID, postId, changeId: change.id });
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
