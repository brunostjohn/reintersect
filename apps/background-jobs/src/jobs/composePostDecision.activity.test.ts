import type {
  DecidedDecisionExtraction,
  DecisionComposition,
  DecisionConversation,
} from "@reintersect/decisions";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import {
  postCounts,
  postCountsSelect,
  teamHead,
  teamHeadSelect,
  updateTeamHead,
} from "@reintersect/database/turnState";
import { decodeUlidTime, deterministicUlid } from "@reintersect/database/ulid";
import { COMPOSITION_PROMPT_VERSION, DECISION_PIPELINE_VERSION } from "@reintersect/decisions";
import { AiObservabilityTestLayer, PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option, Redacted } from "effect";
import { decisionGatherVersion } from "#decisions/firewall";
import { Notifications } from "#exports/services/notifications";
import { ComposePostDecision } from "#jobs/composePostDecision";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";

const extraction = {
  schemaVersion: "1",
  outcome: "decided",
  members: [{ memberId: BRUNO_MEMBER_ID, displayName: "Bruno" }],
  decision: {
    id: "decision-1",
    statement: "Use the original plan.",
    sources: [{ messageId: ALL_HANDS_DISCUSSION_POST_ID, quote: null }],
    contributors: [{ memberId: BRUNO_MEMBER_ID, kind: "proposed" }],
    category: "process",
    impactDomains: [],
    evidenceIds: [],
    goalIds: [],
  },
  goals: [],
  entities: [],
  evidence: [],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
  relatedMembers: [],
} satisfies DecidedDecisionExtraction;

const composition = {
  schemaVersion: "1",
  title: "Use the original plan",
  summary: [
    {
      type: "text",
      text: "The original plan was selected.",
      evidence: [{ type: "decision", id: "decision-1" }],
    },
  ],
  context: [],
} satisfies DecisionComposition;

const conversation = {
  schemaVersion: "1",
  conversationId: ALL_HANDS_DISCUSSION_POST_ID,
  referenceTime: "2026-09-03T18:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: null,
  title: [{ type: "text", text: "Choose a plan" }],
  members: extraction.members,
  references: [],
  messages: [
    {
      messageId: ALL_HANDS_DISCUSSION_POST_ID,
      kind: "post",
      authorMemberId: BRUNO_MEMBER_ID,
      parentMessageId: null,
      createdAt: "2026-09-03T17:00:00.000Z",
      content: [{ type: "text", text: "Use the original plan." }],
    },
  ],
} satisfies DecisionConversation;

const fixtureLayers = Layer.mergeAll(
  Layer.succeed(Notifications, (() => Effect.void) as never),
  Layer.succeed(SearchSyncScheduler, {
    scheduleAssetSync: () => Effect.void,
    scheduleCallTranscriptSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: () => Effect.void,
    scheduleMemoriesSync: () => Effect.void,
    scheduleAgentConversationMessagesSync: () => Effect.void,
  }),
  Layer.succeed(MemoryScheduling, {
    scheduleConversationExtraction: () => Effect.void,
    scheduleCodingSessionExtraction: () => Effect.void,
    scheduleIngestedCodingSessionExtraction: () => Effect.void,
    scheduleCallExtraction: () => Effect.void,
    scheduleCallMirror: () => Effect.void,
    rescheduleConversationExtraction: () => Effect.void,
    scheduleProfileRefresh: () => Effect.void,
    scheduleDeferredProfileRefresh: () => Effect.void,
    scheduleDecisionMirror: () => Effect.void,
    schedulePostExtraction: () => Effect.void,
    scheduleBackfill: () => Effect.void,
    scheduleMemoryReinforcement: () => Effect.void,
    scheduleMemoryClarification: () => Effect.void,
    scheduleDerivedPostLinks: () => Effect.void,
    scheduleChatImportMemory: () => Effect.void,
  }),
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
  AiObservabilityTestLayer,
);

const createGatheredRun = Effect.fn("test.createGatheredRun")(function* (
  gatherVersion: string | null,
) {
  const db = yield* PrismaService;

  const run = yield* db.teamMessageBoardPostDecisionRun.create({
    data: {
      id: createId(),
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      status: "composing",
      requestedByMemberId: BRUNO_MEMBER_ID,
      privateData: {
        create: {
          pipelineVersion: DECISION_PIPELINE_VERSION,
          gatherVersion,
          compositionPromptVersion: COMPOSITION_PROMPT_VERSION,
          extraction,
          composition,
          conversation,
        },
      },
    },
  });
  yield* db.teamMessageBoardPost.update({
    where: { id: run.postId },
    data: { latestDecisionRunId: run.id },
  });

  return run;
});

const createRun = createGatheredRun(null);

describe("decision publication activity", () => {
  it.effect(
    "publishes activity atomically with the decision and does not duplicate it on delivery retry",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const analytics = yield* PosthogTest;

        const run = yield* createRun;
        const before = postCounts(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: run.postId },
            select: postCountsSelect,
          }),
        );
        const futureTime = new Date("2028-01-01T12:00:00.000Z").getTime();
        const activityId = deterministicUlid(futureTime, "future-activity");
        const mentionId = deterministicUlid(futureTime + 1, "future-mention");
        yield* db.teamMessageBoardEvent.update({
          where: { postId: run.postId },
          data: { activitySortPath: activityId },
        });
        yield* updateTeamHead({
          teamId: ALL_HANDS_TEAM_ID,
          data: { latestActivityId: activityId },
        });
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: mentionId,
            kind: "postMentioned",
            rootPostId: run.postId,
            sortPath: mentionId,
          },
        });
        yield* ComposePostDecision.run({ decisionRunId: run.id }, Option.none());

        const decision = yield* db.teamMessageBoardPostDecision.findUniqueOrThrow({
          where: { sourceRunId: run.id },
          include: { event: true },
        });
        expect(decision.createdAt.getTime()).toBe(futureTime + 2);
        expect(decodeUlidTime(decision.event?.id ?? "")).toBe(futureTime + 2);
        expect((decision.event?.id ?? "") > mentionId).toBe(true);
        expect(decision.event).toMatchObject({
          kind: "postResolved",
          decisionId: decision.id,
          actorMemberId: BRUNO_MEMBER_ID,
        });
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: run.postId },
          select: {
            ...postCountsSelect,
            currentDecisionId: true,
            feedEvent: { select: { activitySortPath: true } },
          },
        });
        expect(post.currentDecisionId).toBe(decision.id);
        expect(postCounts(post).eventCount).toBe(before.eventCount + 1);
        expect(post.feedEvent?.activitySortPath).toBe(decision.event?.id);
        expect(
          teamHead(
            yield* db.team.findUniqueOrThrow({
              where: { id: ALL_HANDS_TEAM_ID },
              select: teamHeadSelect,
            }),
          ).latestActivityId,
        ).toBe(decision.event?.id);
        expect(
          (yield* analytics.getCapturedEvents).filter(
            ({ event }) => event === "decision_published",
          ),
        ).toMatchObject([
          { properties: { decision_id: decision.id, post_event_id: decision.event?.id } },
        ]);

        yield* db.teamMessageBoardPostDecisionRun.update({
          where: { id: run.id },
          data: { status: "publishing" },
        });
        yield* ComposePostDecision.run({ decisionRunId: run.id }, Option.none());
        expect(
          yield* db.teamMessageBoardPostEvent.count({ where: { decisionId: decision.id } }),
        ).toBe(1);
        expect(
          yield* db.teamMessageBoardActivity.count({ where: { id: decision.event?.id } }),
        ).toBe(1);
        expect(
          postCounts(
            yield* db.teamMessageBoardPost.findUniqueOrThrow({
              where: { id: run.postId },
              select: postCountsSelect,
            }),
          ).eventCount,
        ).toBe(before.eventCount + 1);
      }).pipe(Effect.provide(Layer.mergeAll(createAllDbsLayer({ seed: true }), fixtureLayers))),
  );

  it.effect("does not record a resolution for failed or superseded attempts", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const failed = yield* createRun;
      yield* db.teamMessageBoardPostDecisionRun.update({
        where: { id: failed.id },
        data: { status: "failed" },
      });
      yield* ComposePostDecision.run({ decisionRunId: failed.id }, Option.none());
      const superseded = yield* createRun;
      yield* createRun;
      yield* ComposePostDecision.run({ decisionRunId: superseded.id }, Option.none());
      expect(
        yield* db.teamMessageBoardPostDecision.count({
          where: { sourceRunId: { in: [failed.id, superseded.id] } },
        }),
      ).toBe(0);
      expect(
        yield* db.teamMessageBoardPostEvent.count({
          where: { rootPostId: failed.postId, kind: "postResolved" },
        }),
      ).toBe(0);
      expect(
        yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
          where: { id: superseded.id },
          select: { status: true },
        }),
      ).toEqual({ status: "superseded" });
    }).pipe(Effect.provide(Layer.mergeAll(createAllDbsLayer({ seed: true }), fixtureLayers))),
  );

  it.effect("marks a decision crossable only when it was gathered under the firewall", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const crossableOf = Effect.fn("test.crossableOf")(function* (gatherVersion: string) {
        const run = yield* createGatheredRun(gatherVersion);

        yield* ComposePostDecision.run({ decisionRunId: run.id }, Option.none());

        const decision = yield* db.teamMessageBoardPostDecision.findUniqueOrThrow({
          where: { sourceRunId: run.id },
          select: { crossable: true },
        });

        return decision.crossable;
      });

      expect(yield* crossableOf(decisionGatherVersion(false))).toBe(false);
      expect(yield* crossableOf(decisionGatherVersion(true))).toBe(true);
    }).pipe(Effect.provide(Layer.mergeAll(createAllDbsLayer({ seed: true }), fixtureLayers))),
  );
});
