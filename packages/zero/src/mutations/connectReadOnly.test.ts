import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  DECISION_DEMO_POST_ID,
  PrismaService,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { ConnectCircleReadOnlyError } from "@reintersect/effect/errors";
import { Effect, Exit } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator, validParagraphContent } from "#__test__/index";
import {
  aiExecuteClientMutators,
  commentReactionClientMutators,
  decisionClientMutators,
  postReactionClientMutators,
} from "#mutations/index";

const POST_ID = DECISION_DEMO_POST_ID;

const connectAllHandsAsPeer = Effect.fn("test.connectAllHandsAsPeer")(function* (
  status: "active" | "disconnected",
) {
  const db = yield* PrismaService;

  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: createId() } } },
  });

  yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "peer",
      status,
      teamId: ALL_HANDS_TEAM_ID,
      displayName: "Acme",
    },
  });
});

const seedReactionTargets = Effect.fn("test.seedReactionTargets")(function* () {
  const db = yield* PrismaService;

  const comment = yield* db.teamMessageBoardPostComment.create({
    data: { postId: POST_ID, authorId: BRUNO_MEMBER_ID, content: validParagraphContent },
  });
  const postReactionId = createId();
  const commentReactionId = createId();

  yield* runMutator(postReactionClientMutators.create, {
    args: { id: postReactionId, postId: POST_ID, emoji: "👍", createdAt: Date.now() },
    ctx: BRUNO_CTX,
  });
  yield* runMutator(commentReactionClientMutators.create, {
    args: { id: commentReactionId, commentId: comment.id, emoji: "👍", createdAt: Date.now() },
    ctx: BRUNO_CTX,
  });

  return { commentId: comment.id, postReactionId, commentReactionId };
});

const decideArgs = () => ({
  postId: POST_ID,
  decisionRunId: createId(),
  resultDecisionId: createId(),
  anchorReplyId: null,
  resolutionNote: null,
});

const executeArgs = () => {
  const now = Date.now();

  return {
    postId: POST_ID,
    conversationId: createId(),
    participantId: createId(),
    shareId: createId(),
    systemEventId: createId(),
    eventId: createUlid(now),
    assistantMessageId: createId(),
    assistantEventId: createUlid(now + 1),
    streamId: createId(),
    startedAt: now,
    modelProvider: "OpenAICodex" as const,
    modelId: "gpt-5.5",
  };
};

const readOnly = Exit.fail(new ConnectCircleReadOnlyError());

describe("[zero.client] decision, agent run and reaction writes in connected circles", () => {
  it.effect("refuses every write in a disconnected peer circle", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { commentId, postReactionId, commentReactionId } = yield* seedReactionTargets();
      const decide = decideArgs();
      const execute = executeArgs();
      const newPostReactionId = createId();
      const newCommentReactionId = createId();

      yield* connectAllHandsAsPeer("disconnected");

      const results = yield* Effect.all({
        decide: runMutator(decisionClientMutators.decide, {
          args: decide,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        remove: runMutator(decisionClientMutators.remove, {
          args: { postId: POST_ID, expectedDecisionId: null, expectedDecisionRunId: null },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        execute: runMutator(aiExecuteClientMutators.executePost, {
          args: execute,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        postReactionCreate: runMutator(postReactionClientMutators.create, {
          args: { id: newPostReactionId, postId: POST_ID, emoji: "🎉", createdAt: Date.now() },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        postReactionDelete: runMutator(postReactionClientMutators.delete, {
          args: { postId: POST_ID, emoji: "👍" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        postReactionDeleteById: runMutator(postReactionClientMutators.deleteById, {
          args: { id: postReactionId, postId: POST_ID },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        commentReactionCreate: runMutator(commentReactionClientMutators.create, {
          args: { id: newCommentReactionId, commentId, emoji: "🎉", createdAt: Date.now() },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        commentReactionDelete: runMutator(commentReactionClientMutators.delete, {
          args: { commentId, emoji: "👍" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        commentReactionDeleteById: runMutator(commentReactionClientMutators.deleteById, {
          args: { id: commentReactionId, commentId },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
      });

      expect(results).toStrictEqual({
        decide: readOnly,
        remove: readOnly,
        execute: readOnly,
        postReactionCreate: readOnly,
        postReactionDelete: readOnly,
        postReactionDeleteById: readOnly,
        commentReactionCreate: readOnly,
        commentReactionDelete: readOnly,
        commentReactionDeleteById: readOnly,
      });

      expect(
        yield* db.teamMessageBoardPostDecisionRun.findUnique({
          where: { id: decide.decisionRunId },
        }),
      ).toBeNull();
      expect(
        yield* db.memberAgentConversation.findUnique({ where: { id: execute.conversationId } }),
      ).toBeNull();
      expect(
        yield* db.teamMessageBoardPostReaction.findUnique({ where: { id: newPostReactionId } }),
      ).toBeNull();
      expect(
        yield* db.teamMessageBoardPostCommentReaction.findUnique({
          where: { id: newCommentReactionId },
        }),
      ).toBeNull();
      expect(
        yield* db.teamMessageBoardPostReaction.findUnique({ where: { id: postReactionId } }),
      ).not.toBeNull();
      expect(
        yield* db.teamMessageBoardPostCommentReaction.findUnique({
          where: { id: commentReactionId },
        }),
      ).not.toBeNull();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps every write available in an active peer circle", () =>
    Effect.gen(function* () {
      const { commentId, postReactionId, commentReactionId } = yield* seedReactionTargets();
      const decide = decideArgs();

      yield* connectAllHandsAsPeer("active");

      const results = yield* Effect.all({
        decide: runMutator(decisionClientMutators.decide, {
          args: decide,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        remove: runMutator(decisionClientMutators.remove, {
          args: {
            postId: POST_ID,
            expectedDecisionId: null,
            expectedDecisionRunId: decide.decisionRunId,
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        execute: runMutator(aiExecuteClientMutators.executePost, {
          args: executeArgs(),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        postReactionCreate: runMutator(postReactionClientMutators.create, {
          args: { id: createId(), postId: POST_ID, emoji: "🎉", createdAt: Date.now() },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        postReactionDeleteById: runMutator(postReactionClientMutators.deleteById, {
          args: { id: postReactionId, postId: POST_ID },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        commentReactionCreate: runMutator(commentReactionClientMutators.create, {
          args: { id: createId(), commentId, emoji: "🎉", createdAt: Date.now() },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        commentReactionDeleteById: runMutator(commentReactionClientMutators.deleteById, {
          args: { id: commentReactionId, commentId },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
      });

      expect(results).toStrictEqual({
        decide: Exit.succeed(undefined),
        remove: Exit.succeed(undefined),
        execute: Exit.succeed(undefined),
        postReactionCreate: Exit.succeed(undefined),
        postReactionDeleteById: Exit.succeed(undefined),
        commentReactionCreate: Exit.succeed(undefined),
        commentReactionDeleteById: Exit.succeed(undefined),
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
