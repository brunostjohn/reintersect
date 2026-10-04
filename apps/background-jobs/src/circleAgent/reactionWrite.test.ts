import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID, customReactionKey } from "@reintersect/effect/schema";
import { createAllDbsLayer, validParagraphContent } from "@reintersect/zero/test";
import { Effect, Exit } from "effect";
import { reactToSource } from "#circleAgent/reactionWrite";
import { AgentWriteAccessLostError, type AgentWriteTurn } from "#circleAgent/writeTypes";

const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const TEST_TIMEOUT = { timeout: 30_000 };

const TestLayer = createAllDbsLayer({ seed: true });

const turnFor = (sourceReplyId: string | null): AgentWriteTurn => ({
  agentReplyId: createId(),
  decisionRunId: createId(),
  postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
  resultDecisionId: createId(),
  runConversationId: createId(),
  sourceReplyId,
  threadRootId: sourceReplyId,
});

const disconnectAllHandsCopy = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      peers: {
        create: {
          kind: "reintersect",
          role: "peer",
          status: "disconnected",
          teamId: ALL_HANDS_TEAM_ID,
          displayName: "Acme",
        },
      },
    },
  });
});

const seedReply = Effect.gen(function* () {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.create({
    data: {
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      authorId: FABIA_MEMBER_ID,
      content: validParagraphContent,
    },
  });

  return reply.id;
});

describe("reactToSource", () => {
  it.effect(
    "reacts to the reply that started the turn as Reintersect",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const replyId = yield* seedReply;
        const turn = turnFor(replyId);

        yield* reactToSource({ turn, member: fabia, key: "👍" });

        const reactions = yield* db.teamMessageBoardPostCommentReaction.findMany({
          where: { commentId: replyId },
        });

        expect(reactions).toHaveLength(1);
        expect(reactions[0]).toMatchObject({
          id: turn.agentReplyId,
          emoji: "👍",
          actorId: CIRCLE_AGENT_ACTOR_ID,
          createdByTeamMemberId: null,
        });
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "reacts to the opening post when the mention was in the post",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const turn = turnFor(null);
        const key = customReactionKey("emoji_1");

        yield* reactToSource({ turn, member: fabia, key });

        const reaction = yield* db.teamMessageBoardPostReaction.findUniqueOrThrow({
          where: { id: turn.agentReplyId },
        });

        expect(reaction).toMatchObject({
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          emoji: key,
          actorId: CIRCLE_AGENT_ACTOR_ID,
        });
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "changes nothing on a repeat",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const replyId = yield* seedReply;
        const turn = turnFor(replyId);
        const react = reactToSource({ turn, member: fabia, key: "🎉" });

        yield* react;
        yield* react;

        expect(
          yield* db.teamMessageBoardPostCommentReaction.count({ where: { commentId: replyId } }),
        ).toBe(1);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "fails with access lost when the member can no longer see the conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const replyId = yield* seedReply;
        const turn = turnFor(replyId);

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
          data: { disabled: true },
        });

        const result = yield* reactToSource({ turn, member: fabia, key: "👍" }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new AgentWriteAccessLostError({
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              memberId: FABIA_MEMBER_ID,
            }),
          ),
        );
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "fails with access lost in a read-only connected copy",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const replyId = yield* seedReply;
        const turn = turnFor(replyId);

        yield* disconnectAllHandsCopy;

        const result = yield* reactToSource({ turn, member: fabia, key: "👍" }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new AgentWriteAccessLostError({
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              memberId: FABIA_MEMBER_ID,
            }),
          ),
        );
        expect(
          yield* db.teamMessageBoardPostCommentReaction.count({ where: { commentId: replyId } }),
        ).toBe(0);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );
});
