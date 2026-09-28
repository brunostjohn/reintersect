import type {
  ArchiveMessageDraft,
  ConvertContext,
  ExportManifest,
  ImportWindow,
  SnapshotDirectMessage,
  ZipArchive,
} from "@reintersect/slack-export";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  dayFileMayOverlap,
  decodeDayFile,
  directMessageId,
  prepareDayFile,
} from "@reintersect/slack-export";
import { Array, Effect, Option, pipe } from "effect";
import { SLACK_ARCHIVE_BATCH_SIZE, SLACK_EXPORT_DAY_FILE_MAX_BYTES } from "#slackImport/constants";

interface DirectMessageRowOptions {
  readonly importId: string;
  readonly directMessage: SnapshotDirectMessage;
  readonly draft: ArchiveMessageDraft;
}

const directMessageRow = ({ importId, directMessage, draft }: DirectMessageRowOptions) =>
  pipe(
    Option.fromNullable(draft.authorSlackUserId),
    Option.flatMap((fromSlackUserId) =>
      Option.map(
        Array.findFirst(directMessage.memberSlackIds, (member) => member !== fromSlackUserId),
        (toSlackUserId) => ({ fromSlackUserId, toSlackUserId }),
      ),
    ),
    Option.filter(({ fromSlackUserId }) =>
      Array.contains(directMessage.memberSlackIds, fromSlackUserId),
    ),
    Option.map(({ fromSlackUserId, toSlackUserId }) => ({
      id: directMessageId({ importId, slackDmId: directMessage.slackDmId, ts: draft.ts }),
      importId,
      slackDmId: directMessage.slackDmId,
      fromSlackUserId,
      toSlackUserId,
      ts: draft.ts,
      content: draft.content ?? Prisma.DbNull,
      plainText: draft.plainText,
      reactions: [...draft.reactions],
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

const stageConversation = Effect.fn("slackImport.stageDirectMessageConversation")(function* ({
  importId,
  archive,
  manifest,
  window,
  ctx,
  directMessage,
}: StageConversationOptions) {
  const db = yield* PrismaService;

  const { slackDmId } = directMessage;
  const dayFiles = Array.filter(manifest.dmDayFilesById.get(slackDmId) ?? [], (dayFile) =>
    dayFileMayOverlap(dayFile.date, window),
  );

  const staged = yield* Effect.forEach(dayFiles, (dayFile) =>
    Effect.gen(function* () {
      const bytes = yield* archive.readEntry(dayFile.entryName, {
        maxBytes: SLACK_EXPORT_DAY_FILE_MAX_BYTES,
      });
      const { messages } = yield* decodeDayFile({ entryName: dayFile.entryName, bytes });
      const { drafts } = yield* prepareDayFile({
        importId,
        channel: { slackChannelId: slackDmId, name: slackDmId },
        messages,
        window,
        ctx,
      });
      const rows = Array.filterMap(drafts, (draft) =>
        directMessageRow({ importId, directMessage, draft }),
      );
      const written = yield* Effect.forEach(
        Array.chunksOf(rows, SLACK_ARCHIVE_BATCH_SIZE),
        (batch) => db.slackImportDirectMessage.createMany({ data: batch, skipDuplicates: true }),
      );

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

export const stageDirectMessages = Effect.fn("slackImport.stageDirectMessages")(function* (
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
