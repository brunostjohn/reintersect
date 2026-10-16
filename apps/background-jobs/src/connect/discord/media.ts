import type { JSONContent } from "@tiptap/core";
import type { ChatFileResource } from "#connect/chat/types";
import type { DiscordMediaFile } from "#connect/discord/types";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { extname } from "node:path";
import { HttpClient } from "@effect/platform";
import { parseLinkUrl } from "@reintersect/effect/links";
import { LinkFetcher } from "@reintersect/effect/services";
import { Array, Chunk, Effect, Option, Record, Schema, Stream } from "effect";
import { documentNodes } from "#connect/chat/renderReferences";
import { rewriteNodes, stringAttr } from "#connect/chat/standInNodes";
import { ConnectApplyRetryableError } from "#connect/types";

export const DISCORD_OUTBOUND_MEDIA_MAX_BYTES = 10 * 1024 * 1024;

const MAX_ATTACHMENTS = 10;

const IMAGE_EXTENSIONS: Readonly<Record<string, string>> = {
  "image/gif": "gif",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

const EXTENSION_PATTERN = /(?<=.)\.[^.]*$/u;

class DiscordMediaTooLarge extends Schema.TaggedError<DiscordMediaTooLarge>()(
  "DiscordMediaTooLarge",
  {},
) {}

interface DownloadDiscordMediaOptions {
  readonly id: string;
  readonly file: ChatFileResource;
  readonly remainingBytes: number;
}

const downloadDiscordMedia = Effect.fn("connect.discord.downloadMedia")(function* ({
  id,
  file,
  remainingBytes,
}: DownloadDiscordMediaOptions) {
  const http = yield* HttpClient.HttpClient;

  const signedUrlClient = HttpClient.withTracerDisabledWhen(http, () => true);
  const client = HttpClient.filterStatusOk(
    HttpClient.followRedirects(HttpClient.withScope(signedUrlClient)),
  );
  return yield* Effect.gen(function* () {
    const response = yield* client.get(file.url);
    const contentType =
      response.headers["content-type"]?.split(";")[0]?.trim().toLowerCase() ?? file.mimeType;

    if (!contentType.startsWith("image/")) return Option.none<DiscordMediaFile>();

    const chunks = yield* response.stream.pipe(
      Stream.mapAccumEffect(0, (size, chunk) =>
        size + chunk.byteLength <= remainingBytes
          ? Effect.succeed([size + chunk.byteLength, chunk] as const)
          : Effect.fail(new DiscordMediaTooLarge()),
      ),
      Stream.runCollect,
    );
    const data = Buffer.concat(Chunk.toReadonlyArray(chunks));
    const name =
      contentType === "image/jpeg" && contentType !== file.mimeType
        ? `${file.name.replace(EXTENSION_PATTERN, "")}.jpg`
        : file.name;
    const suffix = extname(name);
    const base =
      name
        .slice(0, name.length - suffix.length)
        .replace(/[^a-zA-Z0-9-]+/gu, "-")
        .replace(/^-+|-+$/gu, "") || "image";
    const checksum = createHash("sha256").update(data).digest("hex").slice(0, 32);

    return Option.liftPredicate(
      {
        id,
        name: `${base}-${checksum}${suffix}`,
        contentType,
        data,
      } satisfies DiscordMediaFile,
      () => data.byteLength > 0,
    );
  }).pipe(
    Effect.scoped,
    Effect.catchTags({
      RequestError: () =>
        Effect.fail(new ConnectApplyRetryableError({ code: "media_unavailable" })),
      ResponseError: ({ response, reason }) =>
        reason === "Decode" || response.status === 429 || response.status >= 500
          ? Effect.fail(new ConnectApplyRetryableError({ code: "media_unavailable" }))
          : Effect.succeedNone,
      DiscordMediaTooLarge: () => Effect.succeedNone,
    }),
    Effect.timeoutFail({
      duration: "15 seconds",
      onTimeout: () => new ConnectApplyRetryableError({ code: "media_unavailable" }),
    }),
  );
});

const downloadRemoteImage = Effect.fn("connect.discord.downloadRemoteImage")(function* (
  url: string,
  remainingBytes: number,
) {
  const fetcher = yield* LinkFetcher;

  return yield* fetcher.fetchImage(url, { maxBytes: remainingBytes }).pipe(
    Effect.map(({ bytes, contentType }) => {
      const mimeType = contentType.split(";")[0].trim().toLowerCase();
      const extension = Record.get(IMAGE_EXTENSIONS, mimeType);
      const checksum = createHash("sha256").update(url).update(bytes).digest("hex").slice(0, 32);

      return Option.map(
        Option.filter(extension, () => bytes.byteLength > 0),
        (suffix) =>
          ({
            id: url,
            name: `image-${checksum}.${suffix}`,
            contentType: mimeType,
            data: bytes,
          }) satisfies DiscordMediaFile,
      );
    }),
    Effect.catchTags({
      LinkBlockedError: () => Effect.succeedNone,
      LinkInvalidUrlError: () => Effect.succeedNone,
      LinkNotHtmlError: () => Effect.succeedNone,
      LinkTooLargeError: () => Effect.succeedNone,
      LinkTimeoutError: () =>
        Effect.fail(new ConnectApplyRetryableError({ code: "media_unavailable" })),
      LinkUnreachableError: () =>
        Effect.fail(new ConnectApplyRetryableError({ code: "media_unavailable" })),
      LinkUpstreamStatusError: ({ status }) =>
        status === 429 || status >= 500
          ? Effect.fail(new ConnectApplyRetryableError({ code: "media_unavailable" }))
          : Effect.succeedNone,
    }),
  );
});

interface LoadDiscordMediaOptions {
  readonly document: JSONContent;
  readonly files: Readonly<Record<string, ChatFileResource>>;
}

export const loadDiscordMedia = Effect.fn("connect.discord.loadMedia")(function* ({
  document,
  files,
}: LoadDiscordMediaOptions) {
  const ids = Array.dedupe(
    Array.filterMap(documentNodes(document), ({ type, attrs }) =>
      Option.filter(stringAttr(attrs, "id"), () => type === "image"),
    ),
  );
  const candidates = Array.take(
    Array.filterMap(ids, (id) =>
      Option.map(
        Option.filter(
          Record.get(files, id),
          ({ kind, size }) =>
            kind === "image" && size > 0 && size <= DISCORD_OUTBOUND_MEDIA_MAX_BYTES,
        ),
        (file) => ({ id, file }),
      ),
    ),
    MAX_ATTACHMENTS,
  );
  const downloaded = yield* Effect.reduce(
    candidates,
    { files: Array.empty<DiscordMediaFile>(), bytes: 0 },
    (acc, { id, file }) =>
      Effect.gen(function* () {
        const result = yield* downloadDiscordMedia({
          id,
          file,
          remainingBytes: DISCORD_OUTBOUND_MEDIA_MAX_BYTES - acc.bytes,
        });

        return Option.match(result, {
          onNone: () => acc,
          onSome: (attachment) => ({
            files: Array.append(acc.files, attachment),
            bytes: acc.bytes + attachment.data.byteLength,
          }),
        });
      }),
  );

  const remote = yield* Effect.reduce(
    Array.take(remoteImageUrls(document), MAX_ATTACHMENTS - downloaded.files.length),
    downloaded,
    (acc, url) =>
      downloadRemoteImage(url, DISCORD_OUTBOUND_MEDIA_MAX_BYTES - acc.bytes).pipe(
        Effect.map((result) =>
          Option.match(result, {
            onNone: () => acc,
            onSome: (attachment) => ({
              files: Array.append(acc.files, attachment),
              bytes: acc.bytes + attachment.data.byteLength,
            }),
          }),
        ),
      ),
  );

  return remote.files;
});

export const withoutAttachedMedia = (document: JSONContent, ids: ReadonlyArray<string>) =>
  rewriteNodes(document, ({ type, attrs }) =>
    Option.filter(
      Option.as(stringAttr(attrs, "id"), []),
      () =>
        type === "image" && Option.exists(stringAttr(attrs, "id"), (id) => Array.contains(ids, id)),
    ),
  );

export const remoteImageUrls = (document: JSONContent) =>
  Array.take(
    Array.dedupe(
      Array.filterMap(documentNodes(document), ({ type, attrs }) =>
        type === "image" && Option.isNone(stringAttr(attrs, "id"))
          ? Option.filter(stringAttr(attrs, "src"), (src) => Option.isSome(parseLinkUrl(src)))
          : Option.none(),
      ),
    ),
    MAX_ATTACHMENTS,
  );

export const withoutRemoteImages = (document: JSONContent, urls: ReadonlyArray<string>) =>
  rewriteNodes(document, ({ type, attrs }) =>
    Option.filter(
      Option.as(stringAttr(attrs, "src"), []),
      () =>
        type === "image" &&
        Option.isNone(stringAttr(attrs, "id")) &&
        Option.exists(stringAttr(attrs, "src"), (src) => Array.contains(urls, src)),
    ),
  );
