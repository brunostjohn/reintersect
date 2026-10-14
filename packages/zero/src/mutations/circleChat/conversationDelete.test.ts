import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import {
  circleChatClientMutators,
  commentClientMutators,
  postClientMutators,
} from "#mutations/index";

describe("[zero.client] post.delete in a chat circle", () => {
  it.effect(
    "unfiles the conversation's chat messages and deletes only its legacy replies",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = createId();
        const createdAt = Date.now();

        yield* runMutator(postClientMutators.create, {
          args: {
            id: postId,
            teamSlug: "all-hands",
            title: textDocument("Launch plan"),
            content: textDocument("Kick-off notes"),
            createdAt,
            eventId: createUlid(createdAt),
          },
          ctx: BRUNO_CTX,
        });

        const chatRoot = createId();
        const chatSentAt = Date.now();

        yield* runMutator(circleChatClientMutators.send, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            id: chatRoot,
            eventId: createUlid(chatSentAt),
            createdAt: chatSentAt,
            content: textDocument("Shall we ship on Friday?"),
            postId,
            postSubscriberId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        const legacyReply = createId();
        const repliedAt = Date.now();

        yield* runMutator(commentClientMutators.create, {
          args: {
            id: legacyReply,
            postId,
            repliesToId: chatRoot,
            content: textDocument("Friday works"),
            createdAt: repliedAt,
            eventId: createUlid(repliedAt),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        yield* runMutator(postClientMutators.delete, {
          args: { postId, teamSlug: "all-hands" },
          ctx: BRUNO_CTX,
        });

        expect(yield* db.teamMessageBoardPost.findUnique({ where: { id: postId } })).toBeNull();
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: chatRoot } }),
        ).toMatchObject({ postId: null, filing: "corrected", repliesToId: null });
        expect(
          yield* db.circleStreamEntry.findUnique({ where: { messageId: chatRoot } }),
        ).not.toBeNull();
        expect(
          yield* db.teamMessageBoardPostEvent.findUnique({ where: { replyId: chatRoot } }),
        ).toBeNull();
        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: legacyReply } }),
        ).toBeNull();
        expect(yield* db.conversationCard.findUnique({ where: { id: postId } })).toBeNull();
        expect(yield* db.circleStreamEntry.findUnique({ where: { postId } })).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps its status history and model logs as labels and records who deleted it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = createId();
        const postId = createId();
        const sentAt = Date.now();

        yield* runMutator(circleChatClientMutators.send, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            id: messageId,
            eventId: createUlid(sentAt),
            createdAt: sentAt,
            content: textDocument("Shall we ship on Friday?"),
          },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(circleChatClientMutators.startConversation, {
          args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId: createId() },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(circleChatClientMutators.setStatus, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            phase: "waiting",
            changeId: createId(),
            correctionId: createId(),
          },
          ctx: BRUNO_CTX,
        });
        yield* db.cardTaskLog.create({
          data: {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            conversationId: postId,
            cardRevision: 1,
            task: "title",
            role: "primary",
            requestKey: createId(),
            provider: "openrouter",
            pipeline: "frontier",
            promptVersion: "test",
            contractVersion: "test",
            input: {},
            outcome: "applied",
          },
        });
        yield* runMutator(postClientMutators.delete, {
          args: { postId, teamSlug: "all-hands" },
          ctx: BRUNO_CTX,
        });

        const correction = yield* db.conversationCorrection.findFirstOrThrow({
          where: { fromPostId: postId, kind: "delete_conversation" },
        });

        expect(
          yield* db.conversationStatusChange.findMany({ where: { conversationId: postId } }),
        ).toEqual([expect.objectContaining({ postId: null, toPhase: "waiting" })]);
        expect(yield* db.cardTaskLog.findMany({ where: { conversationId: postId } })).toEqual([
          expect.objectContaining({ postId: null, task: "title" }),
        ]);
        expect(correction).toMatchObject({
          actorId: BRUNO_MEMBER_ID,
          messageIds: [messageId],
          toPostId: null,
          fromPhase: "waiting",
        });
        expect(
          yield* db.messagePlacementLog.findMany({
            where: { correctionId: correction.id },
            select: { messageId: true, chosen: true, source: true, filing: true },
          }),
        ).toEqual([{ messageId, chosen: null, source: "person", filing: "corrected" }]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
