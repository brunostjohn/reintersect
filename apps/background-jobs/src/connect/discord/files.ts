import type { TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { DiscordAttachment, DiscordMessageUrlOptions } from "@reintersect/effect/services";
import type { ChatStagedAttachment } from "#connect/chat/types";
import type { DiscordInboundMessage } from "#connect/discord/event";
import { FileSystem, HttpClient, HttpClientRequest } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import {
  DiscordApi,
  DiscordConnect,
  discordMessageUrl,
  S3Service,
} from "@reintersect/effect/services";
import { paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { Array, Duration, Effect, Either, Match, Option, Stream } from "effect";
import { DISCORD_CDN_HOSTS } from "#chatImport/discord/files/constants";
import {
  DiscordFileTransferError,
  DiscordFileUnavailableError,
} from "#chatImport/discord/files/errors";
import { slackFileNode } from "#chatImport/promotionContent";
import { retryable } from "#connect/apply";
import { fileLine, stagedLine } from "#connect/chat/standInInbound";
import { optionalDiscordRead } from "#connect/discord/content";
import { targetFileOwner } from "#connect/fileOwner";
import { CONNECT_FILE_STAGING_CONCURRENCY } from "#connect/types";

export const DISCORD_CONNECT_FILE_MAX_BYTES = 25 * 1024 * 1024;

export const DISCORD_CONNECT_FILE_TIMEOUT = Duration.seconds(25);

const EXPIRED_STATUSES: ReadonlyArray<number> = [403, 404];

const FALLBACK_MIMETYPE = "application/octet-stream";

const SPOILER_FILE_PREFIX = "SPOILER_";

const IMAGE_MIMETYPE_PREFIX = "image/";

const VIDEO_FILE_EXTENSION = /\.(?:3g2|3gp|avi|m4v|mkv|mov|mp4|mpeg|mpg|ogv|webm)$/iu;

const { AttachmentFlags } = DiscordApi;

const isVideoAttachment = ({ contentType, filename }: DiscordAttachment) =>
  Option.exists(contentType, (type) => type.startsWith("video/")) ||
  (!Option.exists(contentType, (type) => type.startsWith(IMAGE_MIMETYPE_PREFIX)) &&
    VIDEO_FILE_EXTENSION.test(filename));

type FileGap = "tooLarge" | "unavailable";

const hostOf = (url: string) =>
  Option.map(Option.liftThrowable(() => new URL(url))(), ({ host }) => host);

const isCdnUrl = (url: string, cdnBaseUrl: string) =>
  Option.exists(hostOf(url), (host) =>
    Array.contains([...DISCORD_CDN_HOSTS, ...Option.toArray(hostOf(cdnBaseUrl))], host),
  );

interface GapLineOptions {
  readonly gap: FileGap;
  readonly name: string;
  readonly location: DiscordMessageUrlOptions;
}

const gapLine = ({ gap, name, location }: GapLineOptions) => {
  const text = Match.value(gap).pipe(
    Match.when("tooLarge", () => m.connect_discord_file_too_large({ name })),
    Match.when("unavailable", () => m.connect_discord_file_unavailable({ name })),
    Match.exhaustive,
  );

  return {
    node: paragraphNode([
      textNode(text, [{ type: "link", attrs: { href: discordMessageUrl(location) } }]),
    ]),
    fileUploadId: Option.none(),
  } satisfies ChatStagedAttachment;
};

const isSpoiler = ({ filename, flags }: DiscordAttachment) =>
  filename.startsWith(SPOILER_FILE_PREFIX) ||
  // biome-ignore lint/suspicious/noBitwiseOperators: Discord attachment flags are a bitfield
  (flags & AttachmentFlags.IsSpoiler) !== 0;

const linkedLine = (text: string, location: DiscordMessageUrlOptions) =>
  stagedLine(fileLine(text, Option.some(discordMessageUrl(location))));

const spoilerText = (spoilers: Array.NonEmptyReadonlyArray<DiscordAttachment>) => {
  if (spoilers.length > 1) return m.connect_discord_file_spoilers({ count: spoilers.length });

  const { contentType } = Array.headNonEmpty(spoilers);

  return Option.exists(contentType, (type) => type.startsWith(IMAGE_MIMETYPE_PREFIX))
    ? m.connect_discord_file_spoiler_image()
    : m.connect_discord_file_spoiler_file();
};

const spoilerLines = (
  spoilers: ReadonlyArray<DiscordAttachment>,
  location: DiscordMessageUrlOptions,
): ReadonlyArray<ChatStagedAttachment> =>
  Array.match(spoilers, {
    onEmpty: () => [],
    onNonEmpty: (hidden) => [linkedLine(spoilerText(hidden), location)],
  });

const forwardedLines = (
  { wire }: DiscordInboundMessage,
  location: DiscordMessageUrlOptions,
): ReadonlyArray<ChatStagedAttachment> => {
  const count = Array.reduce(
    wire.messageSnapshots,
    0,
    (total, { message }) => total + message.attachments.length,
  );

  return count > 0
    ? [linkedLine(m.connect_discord_inbound_forward_attachments({ count }), location)]
    : [];
};

interface FetchCdnFileOptions {
  readonly attachmentId: string;
  readonly url: string;
  readonly path: string;
}

const fetchCdnFile = Effect.fn("connect.discord.fetchFile")(function* ({
  attachmentId,
  url,
  path,
}: FetchCdnFileOptions) {
  const client = yield* HttpClient.HttpClient;
  const fs = yield* FileSystem.FileSystem;
  const discord = yield* DiscordConnect;

  const unavailable = (reason: DiscordFileUnavailableError["reason"]) =>
    new DiscordFileUnavailableError({ sourceFileId: attachmentId, reason });
  const transferFailed = (status: number | null) =>
    new DiscordFileTransferError({ sourceFileId: attachmentId, status });

  if (!isCdnUrl(url, discord.cdnBaseUrl)) return yield* unavailable("forbidden");

  const response = yield* client
    .execute(HttpClientRequest.get(url))
    .pipe(Effect.mapError(() => transferFailed(null)));

  if (Array.contains(EXPIRED_STATUSES, response.status)) return yield* unavailable("expired");
  if (response.status >= 400) return yield* transferFailed(response.status);

  yield* response.stream.pipe(
    Stream.mapError(() => transferFailed(null)),
    Stream.mapAccumEffect(0, (total, chunk) =>
      Effect.if(total + chunk.length > DISCORD_CONNECT_FILE_MAX_BYTES, {
        onTrue: () => Effect.fail(unavailable("tooLarge")),
        onFalse: () => Effect.succeed([total + chunk.length, chunk] as const),
      }),
    ),
    Stream.run(fs.sink(path)),
  );
});

interface DownloadOptions {
  readonly attachment: DiscordAttachment;
  readonly location: DiscordMessageUrlOptions;
  readonly path: string;
}

const download = Effect.fn("connect.discord.downloadFile")(function* ({
  attachment,
  location,
  path,
}: DownloadOptions) {
  const discord = yield* DiscordConnect;

  const attachmentId = attachment.id;
  const refreshed = optionalDiscordRead({
    operation: "message",
    read: discord.message({ channelId: location.channelId, messageId: location.messageId }),
  }).pipe(
    Effect.map(
      Option.flatMap((fresh) =>
        Array.findFirst(fresh.attachments, ({ id }) => id === attachmentId),
      ),
    ),
  );

  yield* fetchCdnFile({ attachmentId, url: attachment.url, path }).pipe(
    Effect.catchTag("DiscordFileUnavailableError", (error) =>
      Effect.if(error.reason === "expired", {
        onTrue: () =>
          Effect.flatMap(refreshed, (fresh) =>
            Option.match(fresh, {
              onNone: () => Effect.fail(error),
              onSome: ({ url }) => fetchCdnFile({ attachmentId, url, path }),
            }),
          ),
        onFalse: () => Effect.fail(error),
      }),
    ),
  );
});

interface StageAttachmentOptions {
  readonly attachment: DiscordAttachment;
  readonly location: DiscordMessageUrlOptions;
  readonly orgId: string;
  readonly memberId: string;
}

const stageAttachment = Effect.fn("connect.discord.stageFile")(function* ({
  attachment,
  location,
  orgId,
  memberId,
}: StageAttachmentOptions) {
  const db = yield* PrismaService;
  const fs = yield* FileSystem.FileSystem;
  const s3 = yield* S3Service;

  const name = attachment.filename || attachment.id;
  const mimetype = Option.getOrElse(attachment.contentType, () => FALLBACK_MIMETYPE);

  if (isVideoAttachment(attachment)) return linkedLine(name, location);

  if (attachment.size > DISCORD_CONNECT_FILE_MAX_BYTES)
    return gapLine({ gap: "tooLarge", name, location });

  const fileUploadId = createId();
  const objectUrl = `${orgId}/files/${fileUploadId}`;
  const copy = Effect.scoped(
    Effect.gen(function* () {
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: "connect-discord-file-" });
      const path = `${directory}/file`;

      yield* download({ attachment, location, path });

      const { size } = yield* fs.stat(path);

      yield* s3.uploadFile({
        bucket: "aphrodite",
        key: objectUrl,
        file: yield* fs.readFile(path),
        contentLength: Number(size),
        contentType: mimetype,
      });

      return Number(size);
    }),
  );
  const uncopied = (reason: FileGap) => Either.left(reason);
  const copied: Either.Either<number, FileGap> = yield* copy.pipe(
    Effect.timeoutTo({
      duration: DISCORD_CONNECT_FILE_TIMEOUT,
      onSuccess: Either.right,
      onTimeout: () => uncopied("unavailable"),
    }),
    Effect.catchTags({
      DiscordFileUnavailableError: ({ reason }) =>
        Effect.succeed(uncopied(reason === "tooLarge" ? "tooLarge" : "unavailable")),
      DiscordFileTransferError: () => Effect.succeed(uncopied("unavailable")),
      S3Error: retryable("file_upload_failed"),
      BadArgument: retryable("file_transfer_failed"),
      SystemError: retryable("file_transfer_failed"),
    }),
  );

  if (Either.isLeft(copied)) {
    yield* Effect.logWarning("Linking a Discord file that was not copied", {
      attachmentId: attachment.id,
      gap: copied.left,
    });

    return gapLine({ gap: copied.left, name, location });
  }

  yield* db.fileUpload.create({
    data: {
      id: fileUploadId,
      fileName: name,
      mimeType: mimetype,
      fileSize: copied.right,
      memberId,
      bucket: "aphrodite",
      objectUrl,
      status: "Pending",
    },
  });

  return {
    fileUploadId: Option.some(fileUploadId),
    node: slackFileNode({ fileUploadId, name, mimetype, sizeBytes: copied.right }),
  } satisfies ChatStagedAttachment;
});

export interface StageDiscordFilesOptions {
  readonly message: DiscordInboundMessage;
  readonly guildId: string;
  readonly targetPeer: TeamConnectionPeer;
  readonly createdByMemberId: string | null;
}

export const stageDiscordFiles = Effect.fn("connect.discord.stageFiles")(function* ({
  message,
  guildId,
  targetPeer,
  createdByMemberId,
}: StageDiscordFilesOptions) {
  const { wire } = message;
  const location = { guildId, channelId: wire.channelId, messageId: wire.id };
  const [copyable, spoilers] = Array.partition(wire.attachments, isSpoiler);
  const lines = [...spoilerLines(spoilers, location), ...forwardedLines(message, location)];

  if (!Array.isNonEmptyReadonlyArray(copyable)) return lines;

  const owner = yield* targetFileOwner(targetPeer, createdByMemberId);

  if (Option.isNone(owner)) {
    yield* Effect.logWarning("No member can own Discord files", { peerId: targetPeer.id });

    return [
      ...Array.map(copyable, (attachment) =>
        gapLine({ gap: "unavailable", name: attachment.filename || attachment.id, location }),
      ),
      ...lines,
    ];
  }

  const { orgId, memberId } = owner.value;
  const staged = yield* Effect.forEach(
    copyable,
    (attachment) => stageAttachment({ attachment, location, orgId, memberId }),
    { concurrency: CONNECT_FILE_STAGING_CONCURRENCY },
  );

  return [...staged, ...lines];
});
