import type { MessageFiling } from "@reintersect/database/generatedClient";
import type { ChatConversation } from "$e2e/fixtures/circleChatSeed";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  bumpLatestStreamEntryId,
  recordConversationReply,
} from "@reintersect/database/circleChat/prisma";
import { buildSortPath, clampSortPath, createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option } from "effect";
import { type TestCircle, TestRuntime } from "$e2e/fixtures/db";

export interface ChatMessageSeed {
  authorMemberId: string;
  text: string;
  conversation?: Pick<ChatConversation, "id">;
  filing?: MessageFiling;
  replyToIndex?: number;
  replyToMessageId?: string;
  sentAt?: Date;
}

export interface SeededChatMessage {
  id: string;
  authorMemberId: string;
  conversationId: string | null;
  entryId: string;
  sentAt: Date;
  text: string;
}

interface CreateChatMessagesOptions {
  circle: Pick<TestCircle, "id">;
  messages: readonly ChatMessageSeed[];
}

const planChatMessages = (messages: readonly ChatMessageSeed[], nowMs: number) => {
  const [, planned] = Array.mapAccum(
    messages,
    Option.none<string>(),
    (previousEntryId, message, index) => {
      const sentAtMs = message.sentAt?.getTime() ?? nowMs + index;
      const entryId = clampSortPath({
        candidate: createUlid(sentAtMs),
        lastSortPath: Option.getOrNull(previousEntryId),
        nowMs: sentAtMs,
      });

      return [
        Option.some(entryId),
        { ...message, id: createId(), entryId, sentAt: new Date(sentAtMs) },
      ] as const;
    },
  );

  return planned;
};

export const createChatMessages = async ({ circle, messages }: CreateChatMessagesOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const planned = planChatMessages(messages, Date.now());
    const replyTargetOf = ({ replyToIndex, replyToMessageId }: ChatMessageSeed) =>
      replyToMessageId ??
      (replyToIndex === undefined ? undefined : planned[replyToIndex]?.id) ??
      null;

    yield* db.$transaction(
      Effect.forEach(
        planned,
        (message) =>
          Effect.gen(function* () {
            const postId = message.conversation?.id ?? null;

            yield* db.teamMessageBoardPostComment.create({
              data: {
                id: message.id,
                authorId: message.authorMemberId,
                content: textDocument(message.text),
                createdAt: message.sentAt,
                updatedAt: message.sentAt,
                filing: message.filing ?? (postId === null ? "pending" : "explicit"),
                postId,
                replyToMessageId: replyTargetOf(message),
                teamId: circle.id,
              },
            });
            yield* Effect.transposeMapOption(Option.fromNullable(postId), (filedPostId) =>
              Effect.gen(function* () {
                yield* db.teamMessageBoardPostEvent.create({
                  data: {
                    id: message.entryId,
                    parentId: null,
                    replyId: message.id,
                    rootPostId: filedPostId,
                    sortPath: buildSortPath(null, message.entryId),
                  },
                });
                yield* db.teamMessageBoardActivity.create({
                  data: {
                    id: message.entryId,
                    actorId: message.authorMemberId,
                    createdAt: message.sentAt,
                    postId: filedPostId,
                    replyId: message.id,
                    teamId: circle.id,
                  },
                });
                yield* db.teamMessageBoardPost.update({
                  where: { id: filedPostId },
                  data: { commentCount: { increment: 1 }, eventCount: { increment: 1 } },
                });
                yield* db.teamMessageBoardEvent.updateMany({
                  where: {
                    postId: filedPostId,
                    OR: [{ activitySortPath: null }, { activitySortPath: { lt: message.entryId } }],
                  },
                  data: { activitySortPath: message.entryId },
                });
                yield* db.team.updateMany({
                  where: {
                    id: circle.id,
                    OR: [{ latestActivityId: null }, { latestActivityId: { lt: message.entryId } }],
                  },
                  data: { latestActivityId: message.entryId },
                });
                yield* recordConversationReply({
                  postId: filedPostId,
                  teamId: circle.id,
                  authorActorId: message.authorMemberId,
                  createdAt: message.sentAt,
                });
              }),
            );
            yield* db.circleStreamEntry.create({
              data: {
                id: message.entryId,
                teamId: circle.id,
                kind: "message",
                messageId: message.id,
                createdAt: message.sentAt,
              },
            });
            yield* bumpLatestStreamEntryId({ teamId: circle.id, entryId: message.entryId });
          }),
        { discard: true },
      ),
    );

    return Array.map(
      planned,
      ({ id, authorMemberId, conversation, entryId, sentAt, text }): SeededChatMessage => ({
        id,
        authorMemberId,
        conversationId: conversation?.id ?? null,
        entryId,
        sentAt,
        text,
      }),
    );
  }).pipe(TestRuntime.runPromise);
