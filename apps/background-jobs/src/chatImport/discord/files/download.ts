import type { DiscordChannelKind } from "#chatImport/discord/crawl/types";
import type { ImportedFileTarget } from "#chatImport/discord/files/upload";
import type { ClaimedImportFile } from "#chatImport/fileQueue";
import { Readable } from "node:stream";
import { FileSystem, HttpClient, HttpClientRequest } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { Discord, S3Service } from "@reintersect/effect/services";
import { Array, Effect, Match, Option, pipe, Stream } from "effect";
import { CHAT_IMPORT_FILE_MAX_BYTES } from "#chatImport/constants";
import { startsInParent } from "#chatImport/discord/crawl/threadMessages";
import {
  DISCORD_CDN_HOSTS,
  DISCORD_FILE_DOWNLOAD_TIMEOUT,
  DISCORD_FILE_RETRY_SCHEDULE,
} from "#chatImport/discord/files/constants";
import {
  DiscordFileDownloadTimeoutError,
  DiscordFileTransferError,
  DiscordFileUnavailableError,
} from "#chatImport/discord/files/errors";
import { stageImportedUpload } from "#chatImport/discord/files/upload";

const EXPIRED_STATUSES: ReadonlyArray<number> = [403, 404];

const hostOf = (url: string) =>
  Option.map(Option.liftThrowable(() => new URL(url))(), (parsed) => parsed.host);

const isAllowedHost = (url: string, cdnBaseUrl: string) =>
  Option.exists(hostOf(url), (host) =>
    Array.contains([...DISCORD_CDN_HOSTS, ...Option.toArray(hostOf(cdnBaseUrl))], host),
  );

const contentLength = (header: string | undefined) =>
  pipe(Option.fromNullable(header), Option.map(Number), Option.filter(Number.isFinite));

interface RefreshChannelOptions {
  readonly sourceChannelId: string;
  readonly sourceThreadId: string | null;
  readonly sourceMessageId: string;
  readonly kind: Option.Option<DiscordChannelKind>;
}

export const refreshChannelId = ({
  sourceChannelId,
  sourceThreadId,
  sourceMessageId,
  kind,
}: RefreshChannelOptions) =>
  Option.match(Option.fromNullable(sourceThreadId), {
    onNone: () => sourceChannelId,
    onSome: (threadId) =>
      threadId === sourceMessageId && Option.exists(kind, startsInParent)
        ? sourceChannelId
        : threadId,
  });

interface FetchCdnFileOptions {
  readonly file: ClaimedImportFile;
  readonly url: string;
  readonly path: string;
}

const fetchCdnFile = Effect.fn("chatImport.discord.fetchCdnFile")(function* ({
  file,
  url,
  path,
}: FetchCdnFileOptions) {
  const client = yield* HttpClient.HttpClient;
  const fs = yield* FileSystem.FileSystem;
  const discord = yield* Discord;

  const { sourceFileId } = file;
  const maxBytes =
    file.sizeBytes > 0
      ? Math.min(file.sizeBytes, CHAT_IMPORT_FILE_MAX_BYTES)
      : CHAT_IMPORT_FILE_MAX_BYTES;
  const unavailable = (reason: DiscordFileUnavailableError["reason"]) =>
    new DiscordFileUnavailableError({ sourceFileId, reason });
  const transferFailed = (status: number | null) =>
    new DiscordFileTransferError({ sourceFileId, status });

  if (!isAllowedHost(url, discord.cdnBaseUrl)) return yield* unavailable("forbidden");

  const response = yield* client
    .execute(HttpClientRequest.get(url))
    .pipe(Effect.mapError(() => transferFailed(null)));

  if (Array.contains(EXPIRED_STATUSES, response.status)) return yield* unavailable("expired");
  if (response.status >= 400) return yield* transferFailed(response.status);
  if (Option.exists(contentLength(response.headers["content-length"]), (n) => n > maxBytes)) {
    return yield* unavailable("tooLarge");
  }

  yield* response.stream.pipe(
    Stream.mapError(() => transferFailed(null)),
    Stream.mapAccumEffect(0, (total, chunk) =>
      Effect.if(total + chunk.length > maxBytes, {
        onTrue: () => Effect.fail(unavailable("tooLarge")),
        onFalse: () => Effect.succeed([total + chunk.length, chunk] as const),
      }),
    ),
    Stream.run(fs.sink(path)),
  );
});

const refreshedAttachmentUrl = Effect.fn("chatImport.discord.refreshAttachmentUrl")(function* (
  file: ClaimedImportFile,
) {
  const db = yield* PrismaService;
  const discord = yield* Discord;

  const missing = new DiscordFileUnavailableError({
    sourceFileId: file.sourceFileId,
    reason: "notFound",
  });
  const message = yield* db.chatArchiveMessage.findUnique({
    where: { id: file.firstMessageId },
    select: { importId: true, sourceChannelId: true, sourceThreadId: true, sourceMessageId: true },
  });

  if (message === null) return yield* missing;

  const channel = yield* db.chatImportChannel.findUnique({
    where: {
      importId_sourceChannelId: {
        importId: message.importId,
        sourceChannelId: message.sourceChannelId,
      },
    },
    select: { kind: true },
  });
  const fresh = yield* discord.message({
    channelId: refreshChannelId({
      ...message,
      kind: Option.map(Option.fromNullable(channel), ({ kind }) => kind),
    }),
    messageId: message.sourceMessageId,
  });
  const attachment = Array.findFirst(
    [...fresh.attachments, ...Array.flatMap(fresh.messageSnapshots, (s) => s.message.attachments)],
    ({ id }) => id === file.sourceFileId,
  );

  return yield* Option.match(attachment, {
    onNone: () => Effect.fail(missing),
    onSome: ({ url }) => Effect.succeed(url),
  });
});

const downloadWithRefresh = Effect.fn("chatImport.discord.downloadWithRefresh")(function* (
  file: ClaimedImportFile,
  path: string,
) {
  const stillExpired = (error: DiscordFileUnavailableError) =>
    Effect.fail(
      error.reason === "expired"
        ? new DiscordFileUnavailableError({ sourceFileId: error.sourceFileId, reason: "notFound" })
        : error,
    );

  yield* fetchCdnFile({ file, url: file.downloadUrl, path }).pipe(
    Effect.catchTag("DiscordFileUnavailableError", (error) =>
      Effect.if(error.reason === "expired", {
        onTrue: () =>
          refreshedAttachmentUrl(file).pipe(
            Effect.flatMap((url) => fetchCdnFile({ file, url, path })),
            Effect.catchTag("DiscordFileUnavailableError", stillExpired),
          ),
        onFalse: () => Effect.fail(error),
      }),
    ),
  );
});

export const uploadDiscordCdnFile = Effect.fn("chatImport.discord.uploadCdnFile")(function* (
  target: ImportedFileTarget,
) {
  const fs = yield* FileSystem.FileSystem;
  const s3 = yield* S3Service;

  const { file } = target;
  const upload = (key: string) =>
    Effect.scoped(
      Effect.gen(function* () {
        const directory = yield* fs.makeTempDirectoryScoped({ prefix: "discord-file-" });
        const path = `${directory}/file`;

        yield* downloadWithRefresh(file, path);

        const sizeBytes = Number((yield* fs.stat(path)).size);

        yield* s3.uploadFile({
          bucket: "aphrodite",
          key,
          file: Readable.from(Stream.toAsyncIterable(fs.stream(path))),
          contentLength: sizeBytes,
          contentType: file.mimetype,
        });

        return sizeBytes;
      }),
    ).pipe(
      Effect.timeoutFail({
        duration: DISCORD_FILE_DOWNLOAD_TIMEOUT,
        onTimeout: () => new DiscordFileDownloadTimeoutError({ sourceFileId: file.sourceFileId }),
      }),
      Effect.retry({
        schedule: DISCORD_FILE_RETRY_SCHEDULE,
        while: (error) =>
          Match.value(error).pipe(
            Match.tag(
              "DiscordFileTransferError",
              "DiscordFileDownloadTimeoutError",
              "S3Error",
              () => true,
            ),
            Match.orElse(() => false),
          ),
      }),
    );

  return yield* stageImportedUpload({ ...target, upload });
});
