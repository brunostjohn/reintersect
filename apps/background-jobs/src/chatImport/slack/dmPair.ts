import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { conversationPairLockMemberId } from "@reintersect/database/locking";
import { documentNode, textDocument } from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Clock, Effect, HashMap, Option, pipe, String } from "effect";

export const DM_MATERIALIZE_CHUNK = 200;

interface MessageDocumentSource {
  readonly content: JSONContent | null;
  readonly plainText: string;
}

interface StagedRow extends MessageDocumentSource {
  readonly id: string;
  readonly fromSourceUserId: string;
  readonly reactions: PrismaJson.ChatArchiveReactions;
  readonly createdAt: Date;
}

export interface DmPair {
  readonly importId: string;
  readonly sourceUserIds: readonly [string, string];
  readonly memberIds: readonly [string, string];
  readonly members: HashMap.HashMap<string, string>;
}

const plainParagraphs = (plainText: string) =>
  pipe(plainText.split(/\n+/), Array.map(String.trim), Array.filter(String.isNonEmpty));

const messageDocument = ({ content, plainText }: MessageDocumentSource) =>
  validateTiptapDocument({ type: "messages", document: documentNode(content?.content ?? []) }).pipe(
    Effect.orElse(() =>
      validateTiptapDocument({
        type: "messages",
        document: textDocument(plainParagraphs(plainText)),
      }),
    ),
    Effect.option,
  );

const pairWhere = ([left, right]: readonly [string, string]) => ({
  OR: [
    { fromSourceUserId: left, toSourceUserId: right },
    { fromSourceUserId: right, toSourceUserId: left },
  ],
});

const chatMessageFor = (pair: DmPair, row: StagedRow) =>
  Effect.map(
    messageDocument(row),
    Option.map((content) => {
      const [leftSlackId] = pair.sourceUserIds;
      const [leftMemberId, rightMemberId] = pair.memberIds;
      const [fromMemberId, toMemberId] =
        row.fromSourceUserId === leftSlackId
          ? [leftMemberId, rightMemberId]
          : [rightMemberId, leftMemberId];

      return {
        id: createId(),
        content,
        createdAt: row.createdAt,
        updatedAt: row.createdAt,
        fromMemberId,
        toMemberId,
      };
    }),
  );

interface ReactionRowsOptions {
  readonly row: StagedRow;
  readonly messageId: string;
  readonly members: HashMap.HashMap<string, string>;
  readonly now: Date;
}

const reactionRows = ({ row, messageId, members, now }: ReactionRowsOptions) =>
  Array.flatMap(row.reactions, ({ unicode, sourceUserIds }) =>
    Array.filterMap(sourceUserIds, (sourceUserId) =>
      Option.all({
        emoji: Option.fromNullable(unicode),
        memberId: HashMap.get(members, sourceUserId),
      }).pipe(Option.map((reaction) => ({ ...reaction, messageId, createdAt: now }))),
    ),
  );

interface RecordConversationOptions {
  readonly pair: DmPair;
  readonly newestMessageId: string;
  readonly count: number;
  readonly opened: boolean;
}

const recordConversation = Effect.fn("chatImport.recordDmConversation")(function* ({
  pair,
  newestMessageId,
  count,
  opened,
}: RecordConversationOptions) {
  const db = yield* PrismaService;

  const [leftMemberId, rightMemberId] = pair.memberIds;
  const directions = [
    [leftMemberId, rightMemberId],
    [rightMemberId, leftMemberId],
  ] as const;
  const conversations = opened ? 1 : 0;

  yield* db.memberChatConversation.updateMany({
    where: {
      OR: Array.map(directions, ([fromMemberId, toMemberId]) => ({ fromMemberId, toMemberId })),
      lastReadMessage: { chatImportDirectMessage: { isNot: null } },
    },
    data: { lastReadMessageId: newestMessageId },
  });
  yield* Effect.forEach(
    directions,
    ([fromMemberId, toMemberId]) =>
      db.memberChatConversation.upsert({
        where: { fromMemberId_toMemberId: { fromMemberId, toMemberId } },
        create: {
          fromMemberId,
          toMemberId,
          lastReadMessageId: newestMessageId,
          unreadCount: 0,
          messageCount: count,
          eventCount: count,
        },
        update: {
          messageCount: { increment: count },
          eventCount: { increment: count },
        },
      }),
    { discard: true },
  );
  yield* db.chatImport.update({
    where: { id: pair.importId },
    data: {
      dmMessagesImported: { increment: count },
      dmConversationsImported: { increment: conversations },
    },
  });

  return conversations;
});

const materializeChunk = Effect.fn("chatImport.materializeDmChunk")(function* (pair: DmPair) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const where = { importId: pair.importId, ...pairWhere(pair.sourceUserIds) };
  const lockMemberId = conversationPairLockMemberId(...pair.memberIds);

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "member" WHERE "id" = ${lockMemberId} FOR NO KEY UPDATE`,
      );

      const rows = yield* db.chatImportDirectMessage.findMany({
        where: { ...where, materializedAt: null },
        orderBy: [{ createdAt: "asc" }, { sourceMessageId: "asc" }],
        take: DM_MATERIALIZE_CHUNK,
        select: {
          id: true,
          fromSourceUserId: true,
          content: true,
          plainText: true,
          reactions: true,
          createdAt: true,
        },
      });

      if (rows.length === 0) return { claimed: 0, conversations: 0, messages: 0 };

      const earlier = yield* db.chatImportDirectMessage.findFirst({
        where: { ...where, materializedMessageId: { not: null } },
        select: { id: true },
      });
      const planned = yield* Effect.forEach(rows, (row) =>
        Effect.map(chatMessageFor(pair, row), (message) => ({ row, message })),
      );
      const messages = Array.getSomes(Array.map(planned, ({ message }) => message));

      yield* db.memberChatMessage.createMany({ data: messages });
      yield* db.memberChatMessageReaction.createMany({
        data: Array.flatMap(planned, ({ row, message }) =>
          Option.match(message, {
            onNone: () => [],
            onSome: ({ id }) => reactionRows({ row, messageId: id, members: pair.members, now }),
          }),
        ),
      });
      yield* db.$executeRaw(Prisma.sql`
        UPDATE "ChatImportDirectMessage" AS d
        SET "materializedMessageId" = v.message_id,
          "materializedAt" = ${now.toISOString()}::timestamp(3)
        FROM unnest(
          ${Array.map(planned, ({ row }) => row.id)}::text[],
          ${Array.map(planned, ({ message }) => Option.getOrNull(Option.map(message, ({ id }) => id)))}::text[]
        ) AS v(id, message_id)
        WHERE d."id" = v.id
      `);

      const conversations = yield* Option.match(Array.last(messages), {
        onNone: () => Effect.succeed(0),
        onSome: (newest) =>
          recordConversation({
            pair,
            newestMessageId: newest.id,
            count: messages.length,
            opened: earlier === null,
          }),
      });

      return { claimed: rows.length, conversations, messages: messages.length };
    }),
  );
});

export const materializePairChunks = (pair: DmPair) =>
  Effect.iterate(
    { more: true, conversations: 0, messages: 0 },
    {
      while: ({ more }) => more,
      body: (totals) =>
        Effect.map(materializeChunk(pair), (chunk) => ({
          more: chunk.claimed === DM_MATERIALIZE_CHUNK,
          conversations: totals.conversations + chunk.conversations,
          messages: totals.messages + chunk.messages,
        })),
    },
  );
