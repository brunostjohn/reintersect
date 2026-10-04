import type { ArchiveOpener } from "#chatImport/discord/extras/types";
import type { ImportedImage } from "#chatImport/images/types";
import { Buffer } from "node:buffer";
import { HttpClient, HttpClientRequest } from "@effect/platform";
import { isRasterImageMimeType } from "@reintersect/effect/imageVariants";
import { Discord } from "@reintersect/effect/services";
import { Array, Chunk, Effect, Option, pipe, Stream, String } from "effect";
import { readArchiveImage } from "#chatImport/discord/extras/archiveImage";
import {
  DISCORD_IMAGE_MISSING_STATUSES,
  DISCORD_IMAGE_RETRY_SCHEDULE,
} from "#chatImport/discord/extras/constants";
import { DiscordImageUnavailableError } from "#chatImport/discord/extras/errors";
import { parseArchiveMediaRef } from "#chatImport/discord/files/archiveMedia";
import { DISCORD_CDN_HOSTS } from "#chatImport/discord/files/constants";

const hostOf = (url: string) =>
  Option.map(Option.liftThrowable(() => new URL(url))(), (parsed) => parsed.host);

const isDiscordImageHost = (url: string, cdnBaseUrl: string) =>
  Option.exists(hostOf(url), (host) =>
    Array.contains([...DISCORD_CDN_HOSTS, ...Option.toArray(hostOf(cdnBaseUrl))], host),
  );

const mediaType = (header: string | undefined) =>
  pipe(
    Option.fromNullable(header),
    Option.map((value) =>
      pipe(value, String.split(";"), Array.headNonEmpty, String.trim, String.toLowerCase),
    ),
    Option.map((type) => (type === "image/jpg" ? "image/jpeg" : type)),
    Option.getOrElse(() => ""),
  );

const contentLength = (header: string | undefined) =>
  pipe(Option.fromNullable(header), Option.map(Number), Option.filter(Number.isFinite));

interface DownloadDiscordImageOptions {
  readonly url: string;
  readonly maxBytes: number;
}

const downloadDiscordImage = Effect.fn("chatImport.discord.downloadImage")(function* ({
  url,
  maxBytes,
}: DownloadDiscordImageOptions) {
  const client = yield* HttpClient.HttpClient;
  const discord = yield* Discord;

  const unavailable = (reason: DiscordImageUnavailableError["reason"]) =>
    new DiscordImageUnavailableError({ reason });

  if (!isDiscordImageHost(url, discord.cdnBaseUrl)) return yield* unavailable("unsupported");

  return yield* Effect.gen(function* () {
    const response = yield* client
      .execute(HttpClientRequest.get(url))
      .pipe(Effect.mapError(() => unavailable("unavailable")));
    const contentType = mediaType(response.headers["content-type"]);

    if (Array.contains(DISCORD_IMAGE_MISSING_STATUSES, response.status)) {
      return yield* unavailable("notFound");
    }
    if (response.status >= 400) return yield* unavailable("unavailable");
    if (!isRasterImageMimeType(contentType)) return yield* unavailable("unsupported");
    if (Option.exists(contentLength(response.headers["content-length"]), (n) => n > maxBytes)) {
      return yield* unavailable("tooLarge");
    }

    const chunks = yield* response.stream.pipe(
      Stream.mapError(() => unavailable("unavailable")),
      Stream.mapAccumEffect(0, (total, chunk) =>
        Effect.if(total + chunk.length > maxBytes, {
          onTrue: () => Effect.fail(unavailable("tooLarge")),
          onFalse: () => Effect.succeed([total + chunk.length, chunk] as const),
        }),
      ),
      Stream.runCollect,
    );
    const image: ImportedImage = {
      contentType,
      bytes: Buffer.concat(Chunk.toReadonlyArray(chunks)),
    };

    return image;
  }).pipe(
    Effect.retry({
      schedule: DISCORD_IMAGE_RETRY_SCHEDULE,
      while: ({ reason }) => reason === "unavailable",
    }),
  );
});

interface LoadDiscordImageOptions {
  readonly url: string;
  readonly maxBytes: number;
  readonly openArchive: ArchiveOpener;
}

export const loadDiscordImage = Effect.fn("chatImport.discord.loadImage")(function* ({
  url,
  maxBytes,
  openArchive,
}: LoadDiscordImageOptions) {
  return yield* Option.match(parseArchiveMediaRef(url), {
    onNone: () => downloadDiscordImage({ url, maxBytes }),
    onSome: (ref) => readArchiveImage({ ref, openArchive, maxBytes }),
  });
});
