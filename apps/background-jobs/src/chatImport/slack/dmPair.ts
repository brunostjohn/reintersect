import type { JSONContent } from "@tiptap/core";
import type { ChunkFile } from "#chatImport/slack/dmFiles";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { conversationPairLockMemberId } from "@reintersect/database/locking";
import { dmPairOf } from "@reintersect/zero/mutations";
import { Array, Clock, Effect, HashMap, Option, Order, Record } from "effect";
import { documentWithFiles } from "#chatImport/promotionContent";
import { recordDmConversation } from "#chatImport/slack/dmConversation";
import { fileSection, lockChunkFiles, placeChunkFiles } from "#chatImport/slack/dmFiles";
import { scheduleDirectMessageSearchSync } from "#chatImport/slack/dmSearch";
import { holdDmHistoryCursor } from "#dmExtras/importHistory";

export const DM_MATERIALIZE_CHUNK = 200;

interface StagedRow {
  readonly id: string;
  readonly fromSourceUserId: string;
  readonly content: JSONContent | null;
  readonly plainText: string;
  readonly reactions: PrismaJson.ChatArchiveReactions;
  readonly editedAt: Date | null;
  readonly createdAt: Date;
}

export interface DmPair {
  readonly importId: string;
  readonly organizationId: string;
  readonly sourceUserIds: readonly [string, string];
  readonly memberIds: readonly [string, string];
  readonly members: HashMap.HashMap<string, string>;
}

interface Chronological {
  readonly id: string;
  readonly createdAt: Date;
}

const CHRONOLOGICAL = Order.combine(
  Order.mapInput(Order.Date, ({ createdAt }: Chronological) => createdAt),
  Order.mapInput(Order.string, ({ id }: Chronological) => id),
);

const pairWhere = ([left, right]: readonly [string, string]) => ({
  OR: [
    { fromSourceUserId: left, toSourceUserId: right },
    { fromSourceUserId: right, toSourceUserId: left },
  ],
});

interface ChatMessageForOptions {
  readonly pair: DmPair;
  readonly row: StagedRow;
  readonly files: ReadonlyArray<ChunkFile>;
}

const chatMessageFor = ({ pair, row, files }: ChatMessageForOptions) =>
  Effect.map(
    documentWithFiles({
      type: "messages",
      content: row.content,
      plainText: row.plainText,
      section: fileSection(files),
    }),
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
        editedAt: row.editedAt,
        fromMemberId,
        toMemberId,
      };
    }),
  );

interface ReactionRowsOptions {
  readonly row: StagedRow;
  readonly messageId: string;
  readonly members: HashMap.HashMap<string, string>;
}

const reactionRows = ({ row, messageId, members }: ReactionRowsOptions) =>
  Array.flatMap(row.reactions, ({ unicode, sourceUserIds }) =>
    Array.filterMap(sourceUserIds, (sourceUserId) =>
      Option.all({
        emoji: Option.fromNullable(unicode),
        memberId: HashMap.get(members, sourceUserId),
      }).pipe(
        Option.map((reaction) => ({
          ...reaction,
          messageId,
          createdAt: row.createdAt,
          updatedAt: row.createdAt,
        })),
      ),
    ),
  );

const materializeChunk = Effect.fn("chatImport.materializeDmChunk")(function* (pair: DmPair) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const where = { importId: pair.importId, ...pairWhere(pair.sourceUserIds) };
  const lockMemberId = conversationPairLockMemberId(...pair.memberIds);

  const chunk = yield* db.$transaction(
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
          editedAt: true,
          createdAt: true,
        },
      });

      if (rows.length === 0) return { claimed: 0, conversations: 0, messageIds: [] };

      const earlier = yield* db.chatImportDirectMessage.findFirst({
        where: { ...where, materializedMessageId: { not: null } },
        select: { id: true },
      });
      const files = yield* lockChunkFiles({
        importId: pair.importId,
        rowIds: Array.map(rows, ({ id }) => id),
      });
      const filesByRow = Array.groupBy(files, ({ firstMessageId }) => firstMessageId);
      const planned = yield* Effect.forEach(rows, (row) =>
        Effect.map(
          chatMessageFor({
            pair,
            row,
            files: Option.getOrElse(Record.get(filesByRow, row.id), () => []),
          }),
          (message) => ({ row, message }),
        ),
      );
      const messages = Array.getSomes(Array.map(planned, ({ message }) => message));

      yield* db.memberChatMessage.createMany({ data: messages });
      yield* db.memberChatMessageReaction.createMany({
        data: Array.flatMap(planned, ({ row, message }) =>
          Option.match(message, {
            onNone: () => [],
            onSome: ({ id }) => reactionRows({ row, messageId: id, members: pair.members }),
          }),
        ),
      });
      yield* placeChunkFiles({
        files,
        placed: Array.filterMap(planned, ({ row, message }) =>
          Option.map(message, ({ id, fromMemberId }) => ({
            rowId: row.id,
            messageId: id,
            fromMemberId,
          })),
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
          recordDmConversation({
            importId: pair.importId,
            memberIds: pair.memberIds,
            newestMessageId: newest.id,
            count: messages.length,
            opened: earlier === null,
          }),
      });

      yield* Effect.transposeMapOption(Array.last(Array.sort(messages, CHRONOLOGICAL)), (newest) =>
        holdDmHistoryCursor({
          organizationId: pair.organizationId,
          ...dmPairOf(...pair.memberIds),
          throughAt: newest.createdAt,
          throughId: newest.id,
        }),
      );

      return {
        claimed: rows.length,
        conversations,
        messageIds: Array.map(messages, ({ id }) => id),
      };
    }),
  );

  yield* scheduleDirectMessageSearchSync(chunk.messageIds);

  return chunk;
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
          messages: totals.messages + chunk.messageIds.length,
        })),
    },
  );

export const pairHasImportedMessages = Effect.fn("chatImport.pairHasImportedDms")(function* (
  pair: DmPair,
) {
  const db = yield* PrismaService;

  const imported = yield* db.chatImportDirectMessage.findFirst({
    where: {
      importId: pair.importId,
      ...pairWhere(pair.sourceUserIds),
      materializedMessageId: { not: null },
    },
    select: { id: true },
  });

  return imported !== null;
});
