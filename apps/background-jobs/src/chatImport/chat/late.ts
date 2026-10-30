import type { ChatSliceRow, OpenChatRow, PlannedComment } from "#chatImport/chat/types";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Cause, Effect, HashSet, Option, Record } from "effect";
import { openImportCircle } from "#chatImport/chat/circle";
import { chatMessageDocument } from "#chatImport/chat/document";
import { settleEmptyStreamHead } from "#chatImport/chat/head";
import { fileLateComments } from "#chatImport/chat/lateFiling";
import { chatCircleTarget, materializeChatRows } from "#chatImport/chat/materialize";
import { mirrorKey, replySourceOf } from "#chatImport/chat/plan";
import { loadChatChannels, loadOpenChatRows } from "#chatImport/chat/slice";
import { isChatMode } from "#chatImport/chatMode";
import { FILE_SELECT } from "#chatImport/promotion";

const loadRowFiles = Effect.fn("chatImport.chat.loadLateRowFiles")(function* (
  rows: ReadonlyArray<ChatSliceRow>,
) {
  const db = yield* PrismaService;

  return yield* db.chatArchiveMessageFile.findMany({
    where: { messageId: { in: Array.map(rows, ({ id }) => id) } },
    select: FILE_SELECT,
  });
});

interface RepliesAwaitingRunOptions {
  readonly importId: string;
  readonly rows: ReadonlyArray<ChatSliceRow>;
}

const repliesAwaitingRun = Effect.fn("chatImport.chat.lateRepliesAwaitingRun")(function* ({
  importId,
  rows,
}: RepliesAwaitingRunOptions) {
  const replies = Array.filterMap(rows, (row) =>
    Option.map(replySourceOf(row), (sourceMessageId) => ({
      id: row.id,
      sourceChannelId: row.sourceChannelId,
      sourceMessageId,
    })),
  );

  if (!Array.isNonEmptyReadonlyArray(replies)) return HashSet.empty<string>();

  const candidateIds = HashSet.fromIterable(Array.map(rows, ({ id }) => id));
  const parents = yield* loadOpenChatRows({
    importId,
    where: {
      OR: Array.map(replies, ({ sourceChannelId, sourceMessageId }) => ({
        sourceChannelId,
        sourceMessageId,
      })),
    },
  });
  const unwritten = Array.filter(parents, ({ row }) => !HashSet.has(candidateIds, row.id));
  const files = yield* loadRowFiles(Array.map(unwritten, ({ row }) => row));
  const ahead = yield* Effect.filter(unwritten, ({ row }) =>
    Effect.map(chatMessageDocument({ message: row, files }), Option.isSome),
  );
  const aheadKeys = HashSet.fromIterable(
    Array.map(ahead, ({ row }) => mirrorKey(row.sourceChannelId, row.sourceMessageId)),
  );

  return HashSet.fromIterable(
    Array.filterMap(replies, ({ id, sourceChannelId, sourceMessageId }) =>
      Option.liftPredicate(id, () =>
        HashSet.has(aheadKeys, mirrorKey(sourceChannelId, sourceMessageId)),
      ),
    ),
  );
});

interface RelinkLateRepliesOptions {
  readonly importId: string;
  readonly archiveIds: ReadonlyArray<string>;
}

const relinkLateReplies = Effect.fn("chatImport.chat.relinkLateReplies")(function* ({
  importId,
  archiveIds,
}: RelinkLateRepliesOptions) {
  const db = yield* PrismaService;

  const relinked = yield* db.$executeRaw(Prisma.sql`
    UPDATE "TeamMessageBoardPostComment" AS c
    SET "replyToMessageId" = parent."commentId",
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM "ChatArchiveMessage" AS parent
    JOIN "ChatArchiveMessage" AS reply
      ON reply."importId" = parent."importId"
      AND reply."sourceChannelId" = parent."sourceChannelId"
      AND reply."sourceMessageId" <> parent."sourceMessageId"
      AND (
        reply."replyToSourceMessageId" = parent."sourceMessageId"
        OR (
          reply."replyToSourceMessageId" IS NULL
          AND reply."provider" = 'slack'
          AND reply."kind" IN ('threadReply', 'broadcast')
          AND reply."sourceThreadId" = parent."sourceMessageId"
        )
      )
    WHERE parent."importId" = ${importId}
      AND parent."id" = ANY(${[...archiveIds]}::text[])
      AND parent."commentId" IS NOT NULL
      AND c."id" = reply."commentId"
      AND c."replyToMessageId" IS NULL
  `);

  yield* Effect.annotateCurrentSpan({ "chat_import.chat.late_relinked": relinked });
});

interface MaterializeLateCircleRowsOptions {
  readonly chatImport: ChatImportRow;
  readonly teamId: string;
  readonly rows: ReadonlyArray<ChatSliceRow>;
}

const materializeLateCircleRows = Effect.fn("chatImport.chat.materializeLateCircleRows")(
  function* ({ chatImport, teamId, rows }: MaterializeLateCircleRowsOptions) {
    const db = yield* PrismaService;

    const circle = yield* openImportCircle(teamId);

    if (Option.isNone(circle)) return;

    const target = chatCircleTarget(chatImport, teamId);
    const channels = yield* loadChatChannels({
      importId: chatImport.id,
      teamId,
      windowStartAt: chatImport.windowStartAt,
    });
    const eligible = HashSet.fromIterable(
      Array.map(
        [...channels.open, ...channels.liveFolds],
        ({ sourceChannelId }) => sourceChannelId,
      ),
    );
    const candidates = Array.filter(rows, ({ sourceChannelId }) =>
      HashSet.has(eligible, sourceChannelId),
    );
    const waiting = yield* repliesAwaitingRun({ importId: chatImport.id, rows: candidates });
    const ready = Array.filter(candidates, ({ id }) => !HashSet.has(waiting, id));

    yield* Effect.annotateCurrentSpan({
      "chat_import.chat.team_id": teamId,
      "chat_import.chat.late_ready": ready.length,
      "chat_import.chat.late_waiting": HashSet.size(waiting),
    });

    if (!Array.isNonEmptyReadonlyArray(ready)) return;

    const leftToRun = ({ _tag }: { readonly _tag: string }) =>
      Effect.logWarning("Skipped writing late chat import rows", {
        importId: chatImport.id,
        teamId,
        reason: _tag,
      }).pipe(Effect.as(Array.empty<PlannedComment>()));
    const comments = yield* materializeChatRows({ chatImport, target, rows: ready }).pipe(
      Effect.map((plan) => plan.comments),
      Effect.catchTags({
        ChatChunkConflict: leftToRun,
        ChatChunkStale: leftToRun,
        ChatCircleNotChatError: leftToRun,
      }),
    );

    if (!Array.isNonEmptyReadonlyArray(comments)) return;

    yield* relinkLateReplies({
      importId: chatImport.id,
      archiveIds: Array.map(comments, ({ archiveId }) => archiveId),
    });
    yield* fileLateComments({
      target,
      circle: circle.value,
      folds: channels.liveFolds,
      rows: ready,
      comments,
    });

    const completed = yield* db.chatImportGroup.findFirst({
      where: { importId: chatImport.id, teamId, promotionCompletedAt: { not: null } },
      select: { id: true },
    });

    yield* settleEmptyStreamHead(teamId).pipe(Effect.when(() => completed !== null));
  },
);

export interface WriteLateRowsOptions {
  readonly chatImport: ChatImportRow;
  readonly found: ReadonlyArray<OpenChatRow>;
}

export const writeLateRows = Effect.fn("chatImport.chat.writeLateRows")(function* ({
  chatImport,
  found,
}: WriteLateRowsOptions) {
  if (!Array.isNonEmptyReadonlyArray(found)) return;

  const files = yield* loadRowFiles(Array.map(found, ({ row }) => row));
  const unsettled = Array.map(files, (file) => ({ ...file, status: "pending" as const }));
  const late = yield* Effect.filter(found, ({ row }) =>
    Effect.zipWith(
      chatMessageDocument({ message: row, files: unsettled }),
      chatMessageDocument({ message: row, files }),
      (withoutFiles, withFiles) => Option.isNone(withoutFiles) && Option.isSome(withFiles),
    ),
  );

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": chatImport.id,
    "chat_import.chat.late_rows": late.length,
  });
  yield* Effect.forEach(
    Record.toEntries(Array.groupBy(late, ({ teamId }) => teamId)),
    ([teamId, entries]) =>
      materializeLateCircleRows({
        chatImport,
        teamId,
        rows: Array.map(entries, ({ row }) => row),
      }),
    { discard: true },
  );
});

export interface MaterializeLateFileRowsOptions {
  readonly chatImport: ChatImportRow;
  readonly sourceFileId: string;
}

export const materializeLateFileRows = Effect.fn("chatImport.chat.materializeLateFileRows")(
  function* ({ chatImport, sourceFileId }: MaterializeLateFileRowsOptions) {
    if (!isChatMode(chatImport)) return;

    const found = yield* loadOpenChatRows({
      importId: chatImport.id,
      where: { files: { some: { importId: chatImport.id, sourceFileId } } },
    });

    yield* writeLateRows({ chatImport, found });
  },
  (effect, { chatImport, sourceFileId }) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not write the chat import rows waiting on a settled file", {
          importId: chatImport.id,
          sourceFileId,
          cause: Cause.pretty(cause),
        }),
      ),
    ),
);
