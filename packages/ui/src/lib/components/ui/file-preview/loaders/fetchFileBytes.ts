import type {
  FetchFileBytesOptions,
  FilePreviewUrls,
} from "#lib/components/ui/file-preview/types.js";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "@effect/platform";
import { Chunk, Effect, Schedule, Schema, Stream } from "effect";
import {
  FilePreviewFetchError,
  FilePreviewTooLargeError,
} from "#lib/components/ui/file-preview/errors.js";

const PresignedUrl = Schema.Struct({ url: Schema.String });

const OBJECT_RETRY = Schedule.exponential("200 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

const previewClient = HttpClient.HttpClient.pipe(
  Effect.map((client) =>
    client.pipe(
      HttpClient.withTracerPropagation(false),
      HttpClient.withTracerDisabledWhen(() => true),
    ),
  ),
);

const usesApi = (urls: FilePreviewUrls) =>
  (urls.content ?? (/^(data|blob):/.test(urls.inline) ? "direct" : "api")) === "api";

const presignedUrl = Effect.fn("filePreview.presign")(function* (inline: string) {
  const client = yield* previewClient;

  const url = new URL(inline, globalThis.location?.href);
  url.searchParams.set("redirect", "false");

  const response = yield* client.get(url).pipe(
    Effect.provideService(FetchHttpClient.RequestInit, { credentials: "include" }),
    Effect.mapError(() => new FilePreviewFetchError({ stage: "presign" })),
  );

  if (response.status >= 400) {
    return yield* new FilePreviewFetchError({ stage: "presign", status: response.status });
  }

  const body = yield* HttpClientResponse.schemaBodyJson(PresignedUrl)(response).pipe(
    Effect.catchTags({
      ResponseError: () => Effect.fail(new FilePreviewFetchError({ stage: "presign" })),
      ParseError: () => Effect.fail(new FilePreviewFetchError({ stage: "presign" })),
    }),
  );

  return body.url;
});

const joinChunks = (chunks: Chunk.Chunk<Uint8Array>, length: number) => {
  const bytes = new Uint8Array(length);
  Chunk.reduce(chunks, 0, (offset, chunk) => {
    bytes.set(chunk.subarray(0, Math.max(0, length - offset)), offset);
    return offset + chunk.length;
  });

  return bytes;
};

const objectBytes = Effect.fn("filePreview.objectBytes")(function* (
  url: string,
  options: FetchFileBytesOptions,
) {
  const client = yield* previewClient;

  const response = yield* client.get(url).pipe(
    Effect.provideService(FetchHttpClient.RequestInit, { credentials: "omit", mode: "cors" }),
    Effect.mapError(() => new FilePreviewFetchError({ stage: "object" })),
  );

  if (response.status >= 400) {
    return yield* new FilePreviewFetchError({ stage: "object", status: response.status });
  }

  const declaredSize = Number(response.headers["content-length"] ?? Number.NaN);
  if (!options.truncate && declaredSize > options.maxBytes) {
    return yield* new FilePreviewTooLargeError({ size: declaredSize });
  }

  const collected = yield* response.stream.pipe(
    Stream.runFoldWhile(
      { chunks: Chunk.empty<Uint8Array>(), size: 0 },
      (state) => state.size <= options.maxBytes,
      (state, chunk) => ({
        chunks: Chunk.append(state.chunks, chunk),
        size: state.size + chunk.length,
      }),
    ),
    Effect.catchTag("ResponseError", () =>
      Effect.fail(new FilePreviewFetchError({ stage: "object" })),
    ),
  );

  const truncated = collected.size > options.maxBytes;
  if (truncated && !options.truncate) {
    return yield* new FilePreviewTooLargeError({ size: collected.size });
  }

  return {
    bytes: joinChunks(collected.chunks, Math.min(collected.size, options.maxBytes)),
    truncated,
  };
});

export const fetchFileBytes = Effect.fn("filePreview.fetchBytes")(function* (
  urls: FilePreviewUrls,
  options: FetchFileBytesOptions,
) {
  const objectUrl = usesApi(urls) ? yield* presignedUrl(urls.inline) : urls.inline;

  return yield* objectBytes(objectUrl, options).pipe(
    Effect.retry({
      schedule: OBJECT_RETRY,
      while: (error) =>
        error._tag === "FilePreviewFetchError" &&
        (error.status === undefined || error.status >= 500),
    }),
  );
}, Effect.provide(FetchHttpClient.layer));
