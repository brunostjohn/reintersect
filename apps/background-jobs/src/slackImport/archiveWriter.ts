import type {
  ArchiveMessageDraft,
  ArchiveMessageFile,
  ConvertContext,
  DayFile,
  ImportWindow,
  PreparedDayFile,
  ZipArchive,
} from "@reintersect/slack-export";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { decodeDayFile, prepareDayFile, skipReasonFor } from "@reintersect/slack-export";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import {
  SLACK_ARCHIVE_BATCH_SIZE,
  SLACK_EXPORT_DAY_FILE_MAX_BYTES,
  SLACK_FILE_MAX_BYTES,
} from "#slackImport/constants";
import { ensurePlaceholderPeople } from "#slackImport/people";

export interface ArchiveChannel {
  readonly slackChannelId: string;
  readonly name: string;
  readonly teamId: string;
  readonly pinnedMessageTs: ReadonlyArray<string>;
  readonly fold: boolean;
}

export interface ArchiveTarget {
  readonly importId: string;
  readonly organizationId: string;
  readonly channel: ArchiveChannel;
  readonly authorIds: ReadonlyMap<string, string>;
}

const archiveRow = (
  { organizationId, channel, authorIds }: ArchiveTarget,
  draft: ArchiveMessageDraft,
) => ({
  id: draft.id,
  organizationId,
  importId: draft.importId,
  teamId: channel.teamId,
  slackChannelId: draft.slackChannelId,
  slackChannelName: draft.slackChannelName,
  ts: draft.ts,
  threadTs: draft.threadTs,
  kind: draft.kind,
  authorId: pipe(
    Option.fromNullable(draft.authorSlackUserId),
    Option.flatMap((slackUserId) => Option.fromNullable(authorIds.get(slackUserId))),
    Option.getOrNull,
  ),
  authorSlackUserId: draft.authorSlackUserId,
  content: draft.content ?? Prisma.DbNull,
  plainText: draft.plainText,
  reactions: [...draft.reactions],
  replyCount: draft.replyCount,
  latestReplyAt: draft.latestReplyAt,
  editedAt: draft.editedAt,
  pinned: draft.pinned,
  outsideWindow: draft.outsideWindow,
  createdAt: draft.createdAt,
});

const queuedFile = (importId: string, file: ArchiveMessageFile) => {
  const skipReason = Option.getOrNull(skipReasonFor(file, { maxBytes: SLACK_FILE_MAX_BYTES }));

  return {
    importId,
    slackFileId: file.slackFileId,
    name: file.name,
    mimetype: file.mimetype,
    filetype: file.filetype,
    sizeBytes: file.sizeBytes,
    mode: file.mode,
    isExternal: file.isExternal,
    urlPrivateDownload: file.urlPrivateDownload,
    permalink: file.permalink,
    firstMessageId: file.messageId,
    messageAt: file.messageAt,
    priority: 1,
    status: skipReason === null ? ("pending" as const) : ("skipped" as const),
    skipReason,
  };
};

interface WriteBatchOptions {
  readonly target: ArchiveTarget;
  readonly drafts: ReadonlyArray<ArchiveMessageDraft>;
  readonly files: ReadonlyArray<ArchiveMessageFile>;
}

const writeBatch = Effect.fn("slackImport.writeArchiveBatch")(function* ({
  target,
  drafts,
  files,
}: WriteBatchOptions) {
  const db = yield* PrismaService;

  const { importId, channel } = target;
  const queued = pipe(
    Array.dedupeWith(files, (left, right) => left.slackFileId === right.slackFileId),
    Array.map((file) => queuedFile(importId, file)),
  );
  const fileStatus = new Map(Array.map(queued, (row) => [row.slackFileId, row.status] as const));
  const { messages, importFiles } = yield* db.$transaction(
    Effect.gen(function* () {
      const createdMessages = yield* db.slackArchiveMessage.createManyAndReturn({
        data: Array.map(drafts, (draft) => archiveRow(target, draft)),
        skipDuplicates: true,
        select: { kind: true },
      });
      const createdFiles = yield* db.slackImportFile.createManyAndReturn({
        data: queued,
        skipDuplicates: true,
        select: { status: true },
      });

      yield* db.slackArchiveMessageFile.createMany({
        data: Array.map(files, (file) => ({
          messageId: file.messageId,
          importId,
          slackFileId: file.slackFileId,
          position: file.position,
          name: file.name,
          mimetype: file.mimetype,
          sizeBytes: file.sizeBytes,
          mode: file.mode,
          permalink: file.permalink,
          status: fileStatus.get(file.slackFileId) ?? "pending",
        })),
        skipDuplicates: true,
      });
      yield* db.slackImportChannel.update({
        where: {
          importId_slackChannelId: { importId, slackChannelId: channel.slackChannelId },
        },
        data: { messagesImported: { increment: createdMessages.length } },
      });

      return { messages: createdMessages, importFiles: createdFiles };
    }),
  );

  yield* db.slackImport
    .updateMany({
      where: { id: importId },
      data: {
        messagesImported: { increment: messages.length },
        threadsImported: {
          increment: Array.filter(messages, ({ kind }) => kind === "threadParent").length,
        },
        repliesImported: {
          increment: Array.filter(
            messages,
            ({ kind }) => kind === "threadReply" || kind === "broadcast",
          ).length,
        },
        filesTotal: { increment: importFiles.length },
        filesSkipped: {
          increment: Array.filter(importFiles, ({ status }) => status === "skipped").length,
        },
      },
    })
    .pipe(Effect.when(() => messages.length > 0 || importFiles.length > 0));

  return messages.length;
});

const writeArchiveDrafts = Effect.fn("slackImport.writeArchiveDrafts")(function* (
  target: ArchiveTarget,
  { drafts, files }: Pick<PreparedDayFile, "drafts" | "files">,
) {
  const written = yield* Effect.forEach(
    Array.chunksOf(drafts, SLACK_ARCHIVE_BATCH_SIZE),
    (batch) => {
      const ids = HashSet.fromIterable(Array.map(batch, (draft) => draft.id));

      return writeBatch({
        target,
        drafts: batch,
        files: Array.filter(files, (file) => HashSet.has(ids, file.messageId)),
      });
    },
  );

  return Array.reduce(written, 0, (total, count) => total + count);
});

export interface DayFileImportContext {
  readonly target: ArchiveTarget;
  readonly archive: ZipArchive;
  readonly window: ImportWindow;
  readonly ctx: ConvertContext;
}

interface ImportDayFileOptions {
  readonly dayFile: DayFile;
  readonly includeOutsideWindow?: ReadonlySet<string>;
  readonly dropTs?: HashSet.HashSet<string>;
}

const withoutDropped = (prepared: PreparedDayFile, dropTs: HashSet.HashSet<string>) => {
  const drafts = Array.filter(prepared.drafts, ({ ts }) => !HashSet.has(dropTs, ts));
  const ids = HashSet.fromIterable(Array.map(drafts, ({ id }) => id));
  const authors = HashSet.fromIterable(
    Array.filterMap(drafts, ({ authorSlackUserId }) => Option.fromNullable(authorSlackUserId)),
  );

  return {
    drafts,
    files: Array.filter(prepared.files, ({ messageId }) => HashSet.has(ids, messageId)),
    unknownAuthors: Array.filter(prepared.unknownAuthors, ({ slackUserId }) =>
      HashSet.has(authors, slackUserId),
    ),
  } satisfies PreparedDayFile;
};

const skippedDayFile = (dayFile: DayFile) => (error: { readonly _tag: string }) =>
  Effect.logWarning("Skipped an unreadable Slack day file", {
    entryName: dayFile.entryName,
    cause: error._tag,
  }).pipe(Effect.as<ReadonlyArray<ArchiveMessageDraft>>([]));

export const importDayFile = Effect.fn("slackImport.importDayFile")(function* (
  { target, archive, window, ctx }: DayFileImportContext,
  { dayFile, includeOutsideWindow, dropTs = HashSet.empty() }: ImportDayFileOptions,
) {
  const { importId, channel } = target;
  const skip = skippedDayFile(dayFile);

  return yield* Effect.gen(function* () {
    const bytes = yield* archive.readEntry(dayFile.entryName, {
      maxBytes: SLACK_EXPORT_DAY_FILE_MAX_BYTES,
    });
    const { messages } = yield* decodeDayFile({ entryName: dayFile.entryName, bytes });
    const decoded = yield* prepareDayFile({
      importId,
      channel: {
        slackChannelId: channel.slackChannelId,
        name: channel.name,
        pinnedMessageTs: channel.pinnedMessageTs,
      },
      messages,
      window,
      ctx,
      includeOutsideWindow,
      keepBots: channel.fold,
      ignoreWindow: channel.fold,
    });
    const prepared = withoutDropped(decoded, dropTs);
    const placeholders = yield* ensurePlaceholderPeople({
      importId,
      people: prepared.unknownAuthors,
    });

    yield* writeArchiveDrafts(
      { ...target, authorIds: new Map([...target.authorIds, ...placeholders]) },
      prepared,
    );

    return prepared.drafts;
  }).pipe(
    Effect.catchTags({
      ZipEntryReadError: skip,
      ZipEntryTooLargeError: skip,
      ExportDecodeError: skip,
    }),
  );
});
