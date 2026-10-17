import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_POST_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  TRANSCRIPT_FOOTER_ANCHOR,
  transcriptChildId,
  transcriptChildSortPath,
} from "@reintersect/database/agentTranscript";
import { postCounts, postCountsSelect } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { Effect, Exit } from "effect";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import {
  aiExecuteClientMutators,
  ExecuteFocusReplyNotFoundError,
  ExecutePostNotFoundError,
} from "#mutations/ai/execute";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const note = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Start with Linear." }] }],
};

const startedWith = {
  conversationType: "reintersect",
  modelProvider: "OpenAICodex",
  modelId: "gpt-5.5",
};

const executeArgs = (postId: string) => {
  const now = Date.now();

  return {
    postId,
    conversationId: createId(),
    participantId: createId(),
    shareId: createId(),
    systemEventId: createId(),
    eventId: createUlid(now),
    assistantMessageId: createId(),
    assistantEventId: createUlid(now + 1),
    streamId: createId(),
    startedAt: now + 2500,
    modelProvider: "OpenAICodex" as const,
    modelId: "gpt-5.5",
    note,
  };
};

const layer = () => createAllDbsLayer({ seed: true });

const readPostCounts = Effect.fn("test.readExecutePostCounts")(function* (postId: string) {
  const db = yield* PrismaService;

  return postCounts(
    yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: { id: postId },
      select: postCountsSelect,
    }),
  );
});

const notAllowed = (message: string) => ({ _tag: "NotAllowedException", message });

describe("[zero.client] ai.executePost", () => {
  it.effect(
    "creates the circle-shared execute conversation with its hidden brief and placeholder",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const args = executeArgs(DECISION_DEMO_POST_ID);
      const postBefore = yield* readPostCounts(args.postId);

      const result = yield* runMutator(aiExecuteClientMutators.executePost, {
        args,
        ctx: brunoContext,
      }).pipe(Effect.exit);

      expect(result).toStrictEqual(Exit.succeed(undefined));

      const postEvent = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
        where: { id: args.eventId },
      });
      const postAfter = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: args.postId },
      });

      expect(postEvent).toMatchObject({
        kind: "agentExecutionStarted",
        rootPostId: args.postId,
        sortPath: args.eventId,
        actorMemberId: BRUNO_MEMBER_ID,
        agentConversationId: args.conversationId,
        parentId: null,
        replyId: null,
      });
      expect(postAfter.eventCount).toBe(postBefore.eventCount + 1);
      expect(postAfter.commentCount).toBe(postBefore.commentCount);

      const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
        where: { id: args.conversationId },
        include: { state: true, sharedWithCircles: true, participants: true, systemEvents: true },
      });

      expect(conversation).toMatchObject({
        memberId: BRUNO_MEMBER_ID,
        organizationId: REINTERSECT_ORG_ID,
        purpose: "execute",
        conversationType: "reintersect",
        initiatedFromPostId: DECISION_DEMO_POST_ID,
        title: "Execute: Patterns from the first ten onboarding calls",
        hasMultipleParticipants: false,
        state: {
          generationRequestedById: BRUNO_MEMBER_ID,
          hasError: false,
          ongoingStreamId: null,
          eventCount: 2,
          messageCount: 1,
        },
      });
      expect(conversation.state?.generationRequestedAt).not.toBeNull();
      expect(conversation.participants.map(({ memberId }) => memberId)).toStrictEqual([
        BRUNO_MEMBER_ID,
      ]);
      expect(conversation.sharedWithCircles).toHaveLength(1);
      expect(conversation.sharedWithCircles[0]).toMatchObject({
        id: args.shareId,
        teamId: ALL_HANDS_TEAM_ID,
        permission: "readWrite",
        grantedById: BRUNO_MEMBER_ID,
      });
      expect(conversation.systemEvents).toHaveLength(1);
      expect(conversation.systemEvents[0]).toMatchObject({
        id: args.systemEventId,
        actorId: BRUNO_MEMBER_ID,
        kind: "execute",
        data: { kind: "execute", postId: DECISION_DEMO_POST_ID, note, model: startedWith },
      });

      const events = yield* db.memberAgentConversationEvent.findMany({
        where: { conversationId: args.conversationId, parentId: null },
        orderBy: { sortPath: "asc" },
        include: { assistantMessage: true, children: { orderBy: { sortPath: "asc" } } },
      });

      expect(events.map(({ id }) => id)).toStrictEqual([args.eventId, args.assistantEventId]);
      expect(events[0]?.systemEventId).toBe(args.systemEventId);
      expect(events[1]?.assistantMessage?.message).toStrictEqual({
        id: args.assistantMessageId,
        role: "assistant",
        parts: [],
        metadata: { timing: { startedAt: args.startedAt, steps: [] } },
      });
      expect(events[1]?.assistantMessage?.schemaVersion).toBe(2);
      expect(
        events[1]?.children.map(({ id, sortPath, assistantSegmentId }) => ({
          id,
          sortPath,
          assistantSegmentId,
        })),
      ).toStrictEqual(
        [0, TRANSCRIPT_FOOTER_ANCHOR].map((anchor) => {
          const id = transcriptChildId({
            parentId: args.assistantEventId,
            messageId: args.assistantMessageId,
            anchor,
          });

          return {
            id,
            sortPath: transcriptChildSortPath({
              parentSortPath: events[1]?.sortPath ?? "",
              messageId: args.assistantMessageId,
              anchor,
            }),
            assistantSegmentId: id,
          };
        }),
      );
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "records each new execution once and replays the same request as a no-op",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const args = executeArgs(DECISION_DEMO_POST_ID);
      const postBefore = yield* readPostCounts(args.postId);

      const first = yield* runMutator(aiExecuteClientMutators.executePost, {
        args,
        ctx: brunoContext,
      }).pipe(Effect.exit);
      const second = yield* runMutator(aiExecuteClientMutators.executePost, {
        args,
        ctx: brunoContext,
      }).pipe(Effect.exit);

      expect(first).toStrictEqual(Exit.succeed(undefined));
      expect(second).toStrictEqual(Exit.succeed(undefined));

      const shares = yield* db.sharedCircleToMemberAgentConversation.findMany({
        where: { conversationId: args.conversationId },
      });
      const events = yield* db.memberAgentConversationEvent.findMany({
        where: { conversationId: args.conversationId, parentId: null },
      });

      expect(shares).toHaveLength(1);
      expect(events).toHaveLength(2);

      const anotherRun = executeArgs(args.postId);
      yield* runMutator(aiExecuteClientMutators.executePost, {
        args: anotherRun,
        ctx: brunoContext,
      });

      const postEvents = yield* db.teamMessageBoardPostEvent.findMany({
        where: { rootPostId: args.postId, kind: "agentExecutionStarted" },
      });
      const postAfter = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: args.postId },
      });

      expect(postEvents.map(({ agentConversationId }) => agentConversationId).sort()).toEqual(
        [args.conversationId, anotherRun.conversationId].sort(),
      );
      expect(postAfter.eventCount).toBe(postBefore.eventCount + 2);
      expect(postAfter.commentCount).toBe(postBefore.commentCount);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses a post in a circle the caller does not belong to",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const args = executeArgs(FABIA_ONLY_MENTION_VISUAL_POST_ID);

      const result = yield* runMutator(aiExecuteClientMutators.executePost, {
        args,
        ctx: brunoContext,
      }).pipe(Effect.exit);

      expect(result).toStrictEqual(
        Exit.fail(new ExecutePostNotFoundError({ postId: FABIA_ONLY_MENTION_VISUAL_POST_ID })),
      );

      const conversation = yield* db.memberAgentConversation.findUnique({
        where: { id: args.conversationId },
      });

      expect(conversation).toBeNull();
      expect(
        yield* db.teamMessageBoardPostEvent.findUnique({ where: { id: args.eventId } }),
      ).toBeNull();
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "records the reply the run was started from",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const reply = yield* db.teamMessageBoardPostComment.findFirstOrThrow({
        where: { postId: DECISION_DEMO_POST_ID },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      const args = { ...executeArgs(DECISION_DEMO_POST_ID), focusReplyId: reply.id };

      const result = yield* runMutator(aiExecuteClientMutators.executePost, {
        args,
        ctx: brunoContext,
      }).pipe(Effect.exit);

      expect(result).toStrictEqual(Exit.succeed(undefined));

      const systemEvent = yield* db.memberAgentConversationSystemEvent.findUniqueOrThrow({
        where: { id: args.systemEventId },
      });

      expect(systemEvent.data).toMatchObject({
        kind: "execute",
        postId: DECISION_DEMO_POST_ID,
        focusReplyId: reply.id,
      });
      expect(
        yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({ where: { id: args.eventId } }),
      ).toMatchObject({ rootPostId: args.postId, parentId: null, replyId: null });
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "records the call window a Do it run was started from",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const call = { callId: "call-1", echoId: "request-7", fromMs: 64_000, toMs: 184_000 };
      const withCall = { ...executeArgs(DECISION_DEMO_POST_ID), call };
      const withoutCall = executeArgs(DECISION_DEMO_POST_ID);

      yield* runMutator(aiExecuteClientMutators.executePost, { args: withCall, ctx: brunoContext });
      yield* runMutator(aiExecuteClientMutators.executePost, {
        args: withoutCall,
        ctx: brunoContext,
      });

      const [recorded, plain] = yield* Effect.all(
        [withCall.systemEventId, withoutCall.systemEventId].map((id) =>
          db.memberAgentConversationSystemEvent.findUniqueOrThrow({ where: { id } }),
        ),
      );

      expect(recorded?.data).toStrictEqual({
        kind: "execute",
        postId: DECISION_DEMO_POST_ID,
        note,
        call,
        model: startedWith,
      });
      expect(plain?.data).toStrictEqual({
        kind: "execute",
        postId: DECISION_DEMO_POST_ID,
        note,
        model: startedWith,
      });
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses a reply that belongs to another post",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const stranger = yield* db.teamMessageBoardPostComment.findFirstOrThrow({
        where: { postId: { not: DECISION_DEMO_POST_ID } },
        select: { id: true },
      });
      const args = { ...executeArgs(DECISION_DEMO_POST_ID), focusReplyId: stranger.id };

      const result = yield* runMutator(aiExecuteClientMutators.executePost, {
        args,
        ctx: brunoContext,
      }).pipe(Effect.exit);

      expect(result).toStrictEqual(
        Exit.fail(
          new ExecuteFocusReplyNotFoundError({
            postId: DECISION_DEMO_POST_ID,
            focusReplyId: stranger.id,
          }),
        ),
      );

      const conversation = yield* db.memberAgentConversation.findUnique({
        where: { id: args.conversationId },
      });

      expect(conversation).toBeNull();
      expect(
        yield* db.teamMessageBoardPostEvent.findUnique({ where: { id: args.eventId } }),
      ).toBeNull();
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "runs a post as the requested harness only on a model that harness runs",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const claudeCode = {
        ...executeArgs(DECISION_DEMO_POST_ID),
        conversationType: "claudeCode" as const,
        modelProvider: "AnthropicClaudeCode" as const,
        modelId: "claude-opus-4",
      };
      const codex = {
        ...executeArgs(DECISION_DEMO_POST_ID),
        conversationType: "codex" as const,
        modelProvider: "AnthropicClaudeCode" as const,
        modelId: "claude-opus-4",
      };

      const started = yield* runMutator(aiExecuteClientMutators.executePost, {
        args: claudeCode,
        ctx: brunoContext,
      }).pipe(Effect.exit);
      const refused = yield* runMutator(aiExecuteClientMutators.executePost, {
        args: codex,
        ctx: brunoContext,
      }).pipe(Effect.flip);

      expect(started).toStrictEqual(Exit.succeed(undefined));
      expect(refused).toMatchObject(
        notAllowed("A codex conversation cannot run AnthropicClaudeCode models."),
      );

      const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
        where: { id: claudeCode.conversationId },
      });

      expect(conversation.conversationType).toBe("claudeCode");
      expect(
        yield* db.memberAgentConversation.findUnique({ where: { id: codex.conversationId } }),
      ).toBeNull();
      expect(
        yield* db.teamMessageBoardPostEvent.findUnique({ where: { id: codex.eventId } }),
      ).toBeNull();
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );
});
