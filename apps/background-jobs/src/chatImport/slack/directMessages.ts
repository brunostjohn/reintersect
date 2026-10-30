import type { ArchiveMessageDraft, ConvertContext, ImportWindow } from "@reintersect/chat-import";
import type { ZipArchive } from "@reintersect/chat-import/zip";
import type { ExportManifest, SnapshotDirectMessage } from "@reintersect/slack-export";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  dayFileMayOverlap,
  decodeDayFile,
  directMessageId,
  prepareDayFile,
} from "@reintersect/slack-export";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import {
  CHAT_IMPORT_ARCHIVE_BATCH_SIZE,
  SLACK_EXPORT_DAY_FILE_MAX_BYTES,
} from "#chatImport/constants";
import { queueDirectMessageFiles } from "#chatImport/slack/dmFileQueue";

interface DirectMessageRowOptions {
  readonly importId: string;
  readonly directMessage: SnapshotDirectMessage;
  readonly draft: ArchiveMessageDraft;
}

const directMessageRow = ({ importId, directMessage, draft }: DirectMessageRowOptions) =>
  pipe(
    Option.fromNullable(draft.authorSourceUserId),
    Option.flatMap((fromSourceUserId) =>
      Option.map(
        Array.findFirst(directMessage.memberSourceIds, (member) => member !== fromSourceUserId),
        (toSourceUserId) => ({ fromSourceUserId, toSourceUserId }),
      ),
    ),
    Option.filter(({ fromSourceUserId }) =>
      Array.contains(directMessage.memberSourceIds, fromSourceUserId),
    ),
    Option.map(({ fromSourceUserId, toSourceUserId }) => ({
      id: directMessageId({
        importId,
        sourceDmId: directMessage.sourceDmId,
        ts: draft.sourceMessageId,
      }),
      importId,
      sourceDmId: directMessage.sourceDmId,
      fromSourceUserId,
      toSourceUserId,
      sourceMessageId: draft.sourceMessageId,
      content: draft.content ?? Prisma.DbNull,
      plainText: draft.plainText,
      reactions: [...draft.reactions],
      editedAt: draft.editedAt,
      createdAt: draft.createdAt,
    })),
  );

const skippedDayFile = (entryName: string) => (error: { readonly _tag: string }) =>
  Effect.logWarning("Skipped an unreadable Slack direct message day file", {
    entryName,
    cause: error._tag,
  }).pipe(Effect.as(0));

export interface StageDirectMessagesOptions {
  readonly importId: string;
  readonly archive: ZipArchive;
  readonly manifest: ExportManifest;
  readonly window: ImportWindow;
  readonly ctx: ConvertContext;
}

interface StageConversationOptions extends StageDirectMessagesOptions {
  readonly directMessage: SnapshotDirectMessage;
}

const stageConversation = Effect.fn("chatImport.stageDirectMessageConversation")(function* ({
  importId,
  archive,
  manifest,
  window,
  ctx,
  directMessage,
}: StageConversationOptions) {
  const db = yield* PrismaService;

  const { sourceDmId } = directMessage;
  const dayFiles = Array.filter(manifest.dmDayFilesById.get(sourceDmId) ?? [], (dayFile) =>
    dayFileMayOverlap(dayFile.date, window),
  );

  const staged = yield* Effect.forEach(dayFiles, (dayFile) =>
    Effect.gen(function* () {
      const bytes = yield* archive.readEntry(dayFile.entryName, {
        maxBytes: SLACK_EXPORT_DAY_FILE_MAX_BYTES,
      });
      const { messages } = yield* decodeDayFile({ entryName: dayFile.entryName, bytes });
      const { drafts, files } = yield* prepareDayFile({
        importId,
        channel: { sourceChannelId: sourceDmId, name: sourceDmId },
        messages,
        window,
        ctx,
      });
      const rows = Array.filterMap(drafts, (draft) =>
        Option.map(directMessageRow({ importId, directMessage, draft }), (row) => ({
          draftId: draft.id,
          row,
        })),
      );
      const written = yield* Effect.forEach(
        Array.chunksOf(
          Array.map(rows, ({ row }) => row),
          CHAT_IMPORT_ARCHIVE_BATCH_SIZE,
        ),
        (batch) => db.chatImportDirectMessage.createMany({ data: batch, skipDuplicates: true }),
      );

      yield* queueDirectMessageFiles({
        importId,
        files,
        rowIdsByDraftId: HashMap.fromIterable(
          Array.map(rows, ({ draftId, row }) => [draftId, row.id] as const),
        ),
      });

      return Array.reduce(written, 0, (total, { count }) => total + count);
    }).pipe(
      Effect.catchTags({
        ZipEntryReadError: skippedDayFile(dayFile.entryName),
        ZipEntryTooLargeError: skippedDayFile(dayFile.entryName),
        ExportDecodeError: skippedDayFile(dayFile.entryName),
      }),
    ),
  );

  return Array.reduce(staged, 0, (total, count) => total + count);
});

export const stageDirectMessages = Effect.fn("chatImport.stageDirectMessages")(function* (
  options: StageDirectMessagesOptions,
) {
  const staged = yield* Effect.forEach(options.manifest.directMessages, (directMessage) =>
    stageConversation({ ...options, directMessage }),
  );
  const total = Array.reduce(staged, 0, (sum, count) => sum + count);

  yield* Effect.annotateCurrentSpan({
    "slack_import.dm.conversations": options.manifest.directMessages.length,
    "slack_import.dm.staged": total,
  });

  return total;
});
