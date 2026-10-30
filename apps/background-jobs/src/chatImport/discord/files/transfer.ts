import type { ZipArchive } from "@reintersect/chat-import/zip";
import type { ChatImportFileRow, ChatImportFileSkipReason } from "#chatImport/fileQueue";
import type { ChatImportRow, ChatImportTrackStatus } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Either, Match, Option, Order } from "effect";
import { materializeLateFileRows } from "#chatImport/chat/late";
import {
  ARCHIVE_MEDIA_SCHEME,
  archiveMediaPartPrefix,
  openArchiveMediaPart,
  parseArchiveMediaRef,
  uploadArchiveMedia,
} from "#chatImport/discord/files/archiveMedia";
import {
  DISCORD_ARCHIVE_FILE_BATCH,
  DISCORD_FILE_CONCURRENCY,
  DISCORD_FILE_RATE_LIMIT_WAIT,
  DISCORD_FILES_IDLE_POLL,
} from "#chatImport/discord/files/constants";
import { uploadDiscordCdnFile } from "#chatImport/discord/files/download";
import { commitDownloadedFile } from "#chatImport/fileCommit";
import {
  chargeAttempt,
  claimNextFiles,
  FileTrickleStep,
  fileSkipReason,
  idleDelay,
  importUploaderMemberId,
  settleFile,
  syncCommittedFile,
} from "#chatImport/fileQueue";

const MESSAGES_UNSETTLED: ReadonlyArray<ChatImportTrackStatus> = ["idle", "queued", "running"];

const RATE_LIMIT_WAIT_MS = Duration.toMillis(DISCORD_FILE_RATE_LIMIT_WAIT);

interface TransferDiscordFileOptions {
  readonly imported: ChatImportRow;
  readonly file: ChatImportFileRow;
  readonly memberId: string;
  readonly archive: Option.Option<ZipArchive>;
}

const transferDiscordFile = Effect.fn("chatImport.discord.transferFile")(function* ({
  imported,
  file,
  memberId,
  archive,
}: TransferDiscordFileOptions) {
  const db = yield* PrismaService;

  const skipped = (reason: ChatImportFileSkipReason) =>
    settleFile({ imported, file, status: "skipped", skipReason: reason }).pipe(
      Effect.as(Option.some(0)),
    );
  const attemptFailed = (code: string) =>
    chargeAttempt({ imported, file, lastErrorCode: code }).pipe(Effect.as(Option.some(0)));
  const rateLimited = Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;

    yield* settleFile({ imported, file, status: "pending" });
    yield* db.chatImport.update({
      where: { id: imported.id },
      data: { rateLimitedUntil: new Date(now + RATE_LIMIT_WAIT_MS) },
    });

    return Option.some(RATE_LIMIT_WAIT_MS);
  });

  yield* Effect.annotateCurrentSpan({ "chat_import.file.id": file.id });

  const skipReason = fileSkipReason(imported, file);
  const url = Option.fromNullable(file.downloadUrl);

  if (Option.isSome(skipReason)) return yield* skipped(skipReason.value);
  if (Option.isNone(url)) return yield* skipped("notFound");

  const claimed = { ...file, downloadUrl: url.value };
  const target = { file: claimed, organizationId: imported.organizationId, memberId };

  return yield* Effect.gen(function* () {
    const { fileUploadId, sizeBytes } = yield* Option.match(parseArchiveMediaRef(url.value), {
      onNone: () => uploadDiscordCdnFile(target),
      onSome: (ref) => uploadArchiveMedia({ ...target, archive, ref }),
    });
    const postIds = yield* commitDownloadedFile({ file: claimed, fileUploadId, sizeBytes });

    yield* materializeLateFileRows({ chatImport: imported, sourceFileId: claimed.sourceFileId });
    yield* syncCommittedFile({ postIds, fileUploadId });

    return Option.some(0);
  }).pipe(
    Effect.catchTags({
      DiscordFileUnavailableError: ({ reason }) =>
        Match.value(reason).pipe(
          Match.when("tooLarge", () => skipped("tooLarge")),
          Match.when("forbidden", () => skipped("forbidden")),
          Match.orElse(() => skipped("notFound")),
        ),
      DiscordFileTransferError: ({ status }) =>
        attemptFailed(status === null ? "discord_cdn_unavailable" : `discord_cdn_${status}`),
      DiscordFileDownloadTimeoutError: () => attemptFailed("timeout"),
      DiscordRequestError: ({ reason }) =>
        Match.value(reason).pipe(
          Match.when("rateLimited", () => rateLimited),
          Match.when("notFound", () => skipped("notFound")),
          Match.when("forbidden", () => skipped("forbidden")),
          Match.orElse((other) => attemptFailed(`discord_${other}`)),
        ),
      DiscordNotConfiguredError: () => attemptFailed("discord_not_configured"),
      S3Error: () => attemptFailed("storage_unavailable"),
      SystemError: () => attemptFailed("filesystem"),
      BadArgument: () => attemptFailed("filesystem"),
      ZipEntryReadError: () => skipped("notFound"),
      ZipEntryTooLargeError: () => skipped("tooLarge"),
    }),
  );
});

interface TransferArchiveBatchOptions {
  readonly imported: ChatImportRow;
  readonly partId: string;
  readonly files: ReadonlyArray<ChatImportFileRow>;
  readonly memberId: string;
}

const transferArchiveBatch = Effect.fn("chatImport.discord.transferArchiveBatch")(function* ({
  imported,
  partId,
  files,
  memberId,
}: TransferArchiveBatchOptions) {
  yield* Effect.annotateCurrentSpan({ "chat_import.discord.archive_batch": files.length });

  return yield* Effect.scoped(
    Effect.gen(function* () {
      const opened = yield* Effect.either(openArchiveMediaPart(partId));

      return yield* Either.match(opened, {
        onLeft: (error) =>
          Effect.forEach(files, (file) =>
            chargeAttempt({ imported, file, lastErrorCode: `archive_${error._tag}` }).pipe(
              Effect.as(Option.some(0)),
            ),
          ),
        onRight: (archive) =>
          Effect.forEach(files, (file) =>
            transferDiscordFile({ imported, file, memberId, archive }),
          ),
      });
    }),
  );
});

const idleStep = Effect.fn("chatImport.discord.filesIdle")(function* (imported: ChatImportRow) {
  const crawling = Array.contains(MESSAGES_UNSETTLED, imported.messagesStatus);

  return Option.match(yield* idleDelay(imported.id), {
    onSome: (delayMs) => FileTrickleStep.Advance({ delayMs }),
    onNone: () =>
      crawling
        ? FileTrickleStep.Advance({ delayMs: Duration.toMillis(DISCORD_FILES_IDLE_POLL) })
        : FileTrickleStep.Complete(),
  });
});

export const transferDiscordFiles = Effect.fn("chatImport.discord.transferFiles")(function* (
  imported: ChatImportRow,
) {
  const importId = imported.id;
  const first = Array.head(yield* claimNextFiles({ importId, limit: 1 }));

  if (Option.isNone(first)) return yield* idleStep(imported);

  const memberId = yield* importUploaderMemberId(imported);
  const head = first.value;
  const delays = yield* Option.match(parseArchiveMediaRef(head.downloadUrl), {
    onNone: () =>
      claimNextFiles({
        importId,
        limit: DISCORD_FILE_CONCURRENCY - 1,
        where: { NOT: { downloadUrl: { startsWith: ARCHIVE_MEDIA_SCHEME } } },
      }).pipe(
        Effect.flatMap((rest) =>
          Effect.forEach(
            [head, ...rest],
            (file) => transferDiscordFile({ imported, file, memberId, archive: Option.none() }),
            { concurrency: DISCORD_FILE_CONCURRENCY },
          ),
        ),
      ),
    onSome: ({ partId }) =>
      claimNextFiles({
        importId,
        limit: DISCORD_ARCHIVE_FILE_BATCH - 1,
        where: { downloadUrl: { startsWith: archiveMediaPartPrefix(partId) } },
      }).pipe(
        Effect.flatMap((rest) =>
          transferArchiveBatch({ imported, partId, files: [head, ...rest], memberId }),
        ),
      ),
  });

  return FileTrickleStep.Advance({
    delayMs: Array.reduce(Array.getSomes(delays), 0, (longest, delay) =>
      Order.max(Order.number)(longest, delay),
    ),
  });
});
