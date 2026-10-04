import type {
  ArchiveMessageDraft,
  ArchiveMessageFile,
  UnknownAuthor,
} from "@reintersect/chat-import";
import type { ChatImportProvider } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { skipReasonFor } from "@reintersect/slack-export";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { CHAT_IMPORT_ARCHIVE_BATCH_SIZE, CHAT_IMPORT_FILE_MAX_BYTES } from "#chatImport/constants";
import { ensurePlaceholderPeople } from "#chatImport/people";

export interface ArchiveChannel {
  readonly sourceChannelId: string;
  readonly name: string;
  readonly teamId: string;
  readonly pinnedMessageIds: ReadonlyArray<string>;
  readonly fold: boolean;
}

export interface ArchiveTarget {
  readonly importId: string;
  readonly organizationId: string;
  readonly channel: ArchiveChannel;
  readonly authorIds: ReadonlyMap<string, string>;
}

interface ArchiveRowOptions {
  readonly target: ArchiveTarget;
  readonly provider: ChatImportProvider;
}

const archiveRow = (
  { target: { organizationId, channel, authorIds }, provider }: ArchiveRowOptions,
  draft: ArchiveMessageDraft,
) => ({
  id: draft.id,
  organizationId,
  importId: draft.importId,
  provider,
  teamId: channel.teamId,
  sourceChannelId: draft.sourceChannelId,
  sourceChannelName: draft.sourceChannelName,
  sourceMessageId: draft.sourceMessageId,
  sourceThreadId: draft.sourceThreadId,
  replyToSourceMessageId: draft.replyToSourceMessageId,
  threadTitle: draft.threadTitle,
  kind: draft.kind,
  authorId: pipe(
    Option.fromNullable(draft.authorSourceUserId),
    Option.flatMap((sourceUserId) => Option.fromNullable(authorIds.get(sourceUserId))),
    Option.getOrNull,
  ),
  authorSourceUserId: draft.authorSourceUserId,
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
  const skipReason = Option.getOrNull(
    skipReasonFor(file, { maxBytes: CHAT_IMPORT_FILE_MAX_BYTES }),
  );

  return {
    importId,
    sourceFileId: file.sourceFileId,
    name: file.name,
    mimetype: file.mimetype,
    filetype: file.filetype,
    sizeBytes: file.sizeBytes,
    mode: file.mode,
    isExternal: file.isExternal,
    downloadUrl: file.downloadUrl,
    permalink: file.permalink,
    firstMessageId: file.messageId,
    messageAt: file.messageAt,
    priority: 1,
    status: skipReason === null ? ("pending" as const) : ("skipped" as const),
    skipReason,
  };
};

interface WriteBatchOptions extends ArchiveRowOptions {
  readonly drafts: ReadonlyArray<ArchiveMessageDraft>;
  readonly files: ReadonlyArray<ArchiveMessageFile>;
}

const writeBatch = Effect.fn("chatImport.writeArchiveBatch")(function* ({
  target,
  provider,
  drafts,
  files,
}: WriteBatchOptions) {
  const db = yield* PrismaService;

  const { importId, channel } = target;
  const queued = pipe(
    Array.dedupeWith(files, (left, right) => left.sourceFileId === right.sourceFileId),
    Array.map((file) => queuedFile(importId, file)),
  );
  const fileStatus = new Map(Array.map(queued, (row) => [row.sourceFileId, row.status] as const));
  const { messages, importFiles } = yield* db.$transaction(
    Effect.gen(function* () {
      const createdMessages = yield* db.chatArchiveMessage.createManyAndReturn({
        data: Array.map(drafts, (draft) => archiveRow({ target, provider }, draft)),
        skipDuplicates: true,
        select: { kind: true },
      });
      const createdFiles = yield* db.chatImportFile.createManyAndReturn({
        data: queued,
        skipDuplicates: true,
        select: { status: true },
      });

      yield* db.chatArchiveMessageFile.createMany({
        data: Array.map(files, (file) => ({
          messageId: file.messageId,
          importId,
          sourceFileId: file.sourceFileId,
          position: file.position,
          name: file.name,
          mimetype: file.mimetype,
          sizeBytes: file.sizeBytes,
          mode: file.mode,
          permalink: file.permalink,
          status: fileStatus.get(file.sourceFileId) ?? "pending",
        })),
        skipDuplicates: true,
      });
      yield* db.chatImportChannel.update({
        where: {
          importId_sourceChannelId: { importId, sourceChannelId: channel.sourceChannelId },
        },
        data: { messagesImported: { increment: createdMessages.length } },
      });

      return { messages: createdMessages, importFiles: createdFiles };
    }),
  );

  yield* db.chatImport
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

export interface PreparedArchiveMessages {
  readonly drafts: ReadonlyArray<ArchiveMessageDraft>;
  readonly files: ReadonlyArray<ArchiveMessageFile>;
  readonly unknownAuthors: ReadonlyArray<UnknownAuthor>;
}

const writeArchiveDrafts = Effect.fn("chatImport.writeArchiveDrafts")(function* (
  { target, provider }: ArchiveRowOptions,
  { drafts, files }: Pick<PreparedArchiveMessages, "drafts" | "files">,
) {
  const written = yield* Effect.forEach(
    Array.chunksOf(drafts, CHAT_IMPORT_ARCHIVE_BATCH_SIZE),
    (batch) => {
      const ids = HashSet.fromIterable(Array.map(batch, (draft) => draft.id));

      return writeBatch({
        target,
        provider,
        drafts: batch,
        files: Array.filter(files, (file) => HashSet.has(ids, file.messageId)),
      });
    },
  );

  return Array.reduce(written, 0, (total, count) => total + count);
});

export const writePreparedArchive = Effect.fn("chatImport.writePreparedArchive")(function* (
  target: ArchiveTarget,
  prepared: PreparedArchiveMessages,
) {
  const db = yield* PrismaService;

  const { provider } = yield* db.chatImport.findUniqueOrThrow({
    where: { id: target.importId },
    select: { provider: true },
  });
  const placeholders = yield* ensurePlaceholderPeople({
    importId: target.importId,
    people: prepared.unknownAuthors,
  });

  return yield* writeArchiveDrafts(
    {
      target: { ...target, authorIds: new Map([...target.authorIds, ...placeholders]) },
      provider,
    },
    prepared,
  );
});
