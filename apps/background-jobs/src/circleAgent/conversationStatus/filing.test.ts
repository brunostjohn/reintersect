import type { CircleAgentActionRecord } from "#circleAgent/turnTypes";
import type { FilingTurn } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { BRUNO_CTX, createAllDbsLayer, validParagraphContent } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Ref } from "effect";
import { circleAgentCheckBackSourceKey } from "#circleAgent/checkBackTypes";
import { loadCircleAgentSource } from "#circleAgent/contextSource";
import { CircleAgentScheduling } from "#circleAgent/scheduling";
import { claimTurn, findCheckBack } from "#circleAgent/turnState";
import { postAgentReply } from "#circleAgent/writes";
import { StructuringScheduling } from "#circleChat/jobs/scheduling";
import { filedPlacement, fileStatusRequest, requestHasThreadReplies } from "./filing.ts";
import { fileInto, STATUS_TEST_TIMEOUT, sendIn } from "./testFixtures.ts";

const TestLayer = createAllDbsLayer({ seed: true });

const MINUTE = 60_000;

const START_MS = Date.now() - MINUTE;

interface ScheduledCall {
  readonly method: string;
  readonly options: unknown;
}

const followUpServices = Effect.gen(function* () {
  const calls = yield* Ref.make<ReadonlyArray<ScheduledCall>>([]);
  const record = (method: string) => (options: unknown) =>
    Ref.update(calls, Array.append<ScheduledCall>({ method, options }));
  const layer = Layer.mergeAll(
    Layer.succeed(StructuringScheduling, {
      advanceCards: record("advanceCards"),
      syncMessages: record("syncMessages"),
      syncPosts: record("syncPosts"),
      bindConversations: record("bindConversations"),
      extractConversations: record("extractConversations"),
    } as never),
    Layer.succeed(CircleAgentScheduling, {
      scheduleRunGeneration: () => Effect.void,
      scheduleDecisionGathering: () => Effect.void,
      scheduleReplyFollowUps: () => Effect.void,
      scheduleBindPostResources: () => Effect.void,
      scheduleTurnAfterBusyThread: () => Effect.void,
    }),
  );

  return { calls, layer };
});

type ActionStatus = CircleAgentActionRecord["status"];

const statusAction = (postId: string, status: ActionStatus = "succeeded") =>
  ({
    id: createId(),
    kind: "status",
    effect: "write",
    toolkit: Option.none(),
    toolName: "SetConversationStatus",
    status,
    targetUrl: Option.none(),
    targetRef: Option.some(postId),
    failureCategory: Option.none(),
    createdAt: new Date(),
    completedAt: Option.none(),
  }) satisfies CircleAgentActionRecord;

const threeConversations = Effect.gen(function* () {
  const request = yield* sendIn({ text: "@Reintersect move pricing to doing", at: START_MS });
  const pricing = yield* sendIn({ text: "pricing page copy", at: START_MS - MINUTE });
  const tokens = yield* sendIn({ text: "design tokens", at: START_MS - 2 * MINUTE });
  const here = yield* fileInto({ messageIds: [request], title: "Launch checklist" });
  const elsewhere = yield* fileInto({ messageIds: [pricing], title: "Pricing page" });
  const third = yield* fileInto({ messageIds: [tokens], title: "Design tokens" });

  return { request, here, elsewhere, third };
});

const messageOf = Effect.fn("test.messageOf")(function* (id: string) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
    where: { id },
    select: { postId: true, filing: true, repliesToId: true, replyToMessageId: true },
  });
});

interface PostReplyAtOptions {
  readonly agentReplyId: string;
  readonly sourceReplyId: string;
  readonly postId: string;
  readonly threadRootId: string | null;
}

const postReplyAt = (options: PostReplyAtOptions) =>
  postAgentReply({
    turn: {
      decisionRunId: createId(),
      resultDecisionId: createId(),
      runConversationId: createId(),
      ...options,
    },
    member: BRUNO_CTX,
    content: validParagraphContent,
  });

interface PromiseCheckBackOptions {
  readonly postId: string;
  readonly promiseReplyId: string;
}

const promiseCheckBack = Effect.fn("test.promiseCheckBack")(function* ({
  postId,
  promiseReplyId,
}: PromiseCheckBackOptions) {
  const db = yield* PrismaService;

  return yield* db.circleAgentCheckBack.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      postId,
      threadRootId: promiseReplyId,
      requestedByMemberId: BRUNO_MEMBER_ID,
      promiseReplyId,
      about: "whether the pricing page shipped",
      dueAt: new Date(START_MS + 60 * MINUTE),
    },
  });
});

const checkBackOf = Effect.fn("test.checkBackOf")(function* (id: string) {
  const db = yield* PrismaService;

  return yield* db.circleAgentCheckBack.findUniqueOrThrow({
    where: { id },
    select: { postId: true, threadRootId: true, status: true },
  });
});

describe("fileStatusRequest", () => {
  it.effect(
    "files the request into the first other conversation it changed, and the reply lands there",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const { request, here, elsewhere, third } = yield* threeConversations;
        const { calls, layer } = yield* followUpServices;
        const agentReplyId = createId();
        const file = fileStatusRequest({
          turn: { id: "turn-filing", postId: here, sourceReplyId: request, agentReplyId },
          member: BRUNO_CTX,
          circleId: ALL_HANDS_TEAM_ID,
          actions: [statusAction(here), statusAction(elsewhere), statusAction(third)],
        }).pipe(Effect.provide(layer));

        const filed = yield* file;

        yield* postReplyAt({
          agentReplyId,
          sourceReplyId: request,
          ...Option.getOrThrow(filed),
        }).pipe(Effect.provide(layer));

        const replayed = yield* file;
        const moves = yield* db.conversationCorrection.findMany({
          where: { teamId: ALL_HANDS_TEAM_ID, kind: "move" },
        });
        const captured = Array.filter(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "circle_chat_correction_made",
        );

        expect(filed).toEqual(Option.some({ postId: elsewhere, threadRootId: request }));
        expect(replayed).toEqual(filed);
        expect(yield* messageOf(request)).toMatchObject({
          postId: elsewhere,
          filing: "corrected",
        });
        expect(yield* messageOf(agentReplyId)).toMatchObject({
          postId: elsewhere,
          repliesToId: null,
          replyToMessageId: request,
        });
        expect(moves).toMatchObject([
          {
            actorId: BRUNO_MEMBER_ID,
            fromPostId: here,
            toPostId: elsewhere,
            messageIds: [request],
          },
        ]);
        expect(captured).toMatchObject([
          { properties: { kind: "move", message_count: 1, origin: "circle_agent" } },
        ]);
        expect(yield* Ref.get(calls)).toEqual(
          expect.arrayContaining([
            {
              method: "advanceCards",
              options: expect.objectContaining({
                teamId: ALL_HANDS_TEAM_ID,
                postIds: [here, elsewhere],
              }),
            },
            { method: "syncMessages", options: [request] },
            { method: "extractConversations", options: [here, elsewhere] },
          ]),
        );
      }).pipe(Effect.provide(TestLayer)),
    STATUS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps the request where it is when only this conversation changed or a change failed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { request, here, elsewhere } = yield* threeConversations;
        const { calls, layer } = yield* followUpServices;
        const fileWith = (actions: ReadonlyArray<CircleAgentActionRecord>) =>
          fileStatusRequest({
            turn: {
              id: "turn-kept",
              postId: here,
              sourceReplyId: request,
              agentReplyId: createId(),
            },
            member: BRUNO_CTX,
            circleId: ALL_HANDS_TEAM_ID,
            actions,
          }).pipe(Effect.provide(layer));

        const onlyHere = yield* fileWith([statusAction(here)]);
        const failedElsewhere = yield* fileWith([
          statusAction(here),
          statusAction(elsewhere, "failed"),
          statusAction(elsewhere, "started"),
        ]);
        const openingPost = yield* fileStatusRequest({
          turn: { id: "turn-post", postId: here, sourceReplyId: null, agentReplyId: createId() },
          member: BRUNO_CTX,
          circleId: ALL_HANDS_TEAM_ID,
          actions: [statusAction(elsewhere)],
        }).pipe(Effect.provide(layer));

        expect(onlyHere).toEqual(Option.none());
        expect(failedElsewhere).toEqual(Option.none());
        expect(openingPost).toEqual(Option.none());
        expect((yield* messageOf(request)).postId).toBe(here);
        expect(
          yield* db.conversationCorrection.count({
            where: { teamId: ALL_HANDS_TEAM_ID, kind: "move" },
          }),
        ).toBe(0);
        expect(yield* Ref.get(calls)).toEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    STATUS_TEST_TIMEOUT,
  );

  it.effect(
    "finds a filed request where it now lives, so a replayed turn loads it there",
    () =>
      Effect.gen(function* () {
        const { request, here, elsewhere } = yield* threeConversations;
        const { layer } = yield* followUpServices;
        const actions = [statusAction(here), statusAction(elsewhere)];
        const turn = { id: "turn-replayed", postId: here, sourceReplyId: request };

        const beforeFiling = yield* filedPlacement({ turn, actions });

        yield* fileStatusRequest({
          turn: { ...turn, agentReplyId: createId() },
          member: BRUNO_CTX,
          circleId: ALL_HANDS_TEAM_ID,
          actions,
        }).pipe(Effect.provide(layer));

        const afterFiling = yield* filedPlacement({ turn, actions });
        const failedOnly = yield* filedPlacement({
          turn,
          actions: [statusAction(elsewhere, "failed")],
        });
        const openingPost = yield* filedPlacement({
          turn: { ...turn, sourceReplyId: null },
          actions,
        });

        expect(beforeFiling).toEqual(Option.none());
        expect(afterFiling).toEqual(Option.some({ postId: elsewhere, threadRootId: request }));
        expect(failedOnly).toEqual(Option.none());
        expect(openingPost).toEqual(Option.none());
      }).pipe(Effect.provide(TestLayer)),
    STATUS_TEST_TIMEOUT,
  );

  it.effect(
    "repoints the turn's pending check back into the filed conversation, where it fires",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { request, here, elsewhere } = yield* threeConversations;
        const { layer } = yield* followUpServices;
        const agentReplyId = createId();
        const promised = yield* promiseCheckBack({ postId: here, promiseReplyId: agentReplyId });
        const unrelated = yield* promiseCheckBack({ postId: here, promiseReplyId: createId() });
        const file = fileStatusRequest({
          turn: { id: "turn-check-back", postId: here, sourceReplyId: request, agentReplyId },
          member: BRUNO_CTX,
          circleId: ALL_HANDS_TEAM_ID,
          actions: [statusAction(elsewhere)],
        }).pipe(Effect.provide(layer));

        const filed = yield* file;

        yield* postReplyAt({
          agentReplyId,
          sourceReplyId: request,
          ...Option.getOrThrow(filed),
        }).pipe(Effect.provide(layer));

        const moved = yield* checkBackOf(promised.id);

        yield* db.circleAgentCheckBack.update({
          where: { id: promised.id },
          data: { postId: here, threadRootId: agentReplyId },
        });

        const replayed = yield* file;
        const row = Option.getOrThrow(yield* findCheckBack(promised.id));
        const checkBackTurn = yield* claimTurn({
          sourceKey: circleAgentCheckBackSourceKey(promised.id),
          organizationId: row.organizationId,
          postId: row.postId,
          sourceReplyId: row.promiseReplyId,
          threadRootId: row.threadRootId,
          triggeredByMemberId: row.requestedByMemberId,
          trigger: "checkBack",
        });
        const source = yield* loadCircleAgentSource({ turn: checkBackTurn, postContent: null });

        expect(replayed).toEqual(filed);
        expect(moved).toEqual({ postId: elsewhere, threadRootId: request, status: "pending" });
        expect(yield* checkBackOf(promised.id)).toEqual(moved);
        expect(yield* checkBackOf(unrelated.id)).toMatchObject({ postId: here });
        expect(row).toMatchObject({ postId: elsewhere, circleId: ALL_HANDS_TEAM_ID });
        expect(source).toMatchObject(
          Option.some({
            checkBack: Option.some({ id: promised.id }),
            threadRootId: request,
            sourceReplyId: Option.some(agentReplyId),
          }),
        );
      }).pipe(Effect.provide(TestLayer)),
    STATUS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps a request with thread replies where it is, and never splits it from a posted reply",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { request, here, elsewhere } = yield* threeConversations;
        const { calls, layer } = yield* followUpServices;
        const teammateReply = yield* sendIn({ text: "already on it", at: START_MS + MINUTE });
        const answered = yield* sendIn({ text: "@Reintersect move tokens", at: START_MS + MINUTE });
        const followUp = yield* fileInto({ messageIds: [answered], title: "Release notes" });
        const agentReplyId = createId();
        const fileFrom = (turn: FilingTurn) =>
          fileStatusRequest({
            turn: { id: createId(), agentReplyId, ...turn },
            member: BRUNO_CTX,
            circleId: ALL_HANDS_TEAM_ID,
            actions: [statusAction(elsewhere)],
          }).pipe(Effect.provide(layer));

        yield* db.teamMessageBoardPostComment.update({
          where: { id: teammateReply },
          data: { postId: here, repliesToId: request },
        });

        const withThread = yield* fileFrom({ postId: here, sourceReplyId: request });

        yield* postReplyAt({
          agentReplyId,
          sourceReplyId: answered,
          postId: followUp,
          threadRootId: null,
        }).pipe(Effect.provide(layer));

        const afterReply = yield* fileFrom({ postId: followUp, sourceReplyId: answered });

        expect(yield* requestHasThreadReplies(request)).toBe(true);
        expect(yield* requestHasThreadReplies(answered)).toBe(false);
        expect(withThread).toEqual(Option.none());
        expect(afterReply).toEqual(Option.none());
        expect(yield* messageOf(request)).toMatchObject({ postId: here });
        expect(yield* messageOf(teammateReply)).toMatchObject({
          postId: here,
          repliesToId: request,
        });
        expect(yield* messageOf(answered)).toMatchObject({ postId: followUp });
        expect(
          yield* db.conversationCorrection.count({
            where: { teamId: ALL_HANDS_TEAM_ID, kind: "move" },
          }),
        ).toBe(0);
        expect(yield* Ref.get(calls)).toEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    STATUS_TEST_TIMEOUT,
  );
});
