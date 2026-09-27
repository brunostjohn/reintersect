import { Buffer } from "node:buffer";
import { FetchHttpClient, HttpClient, type HttpClientResponse } from "@effect/platform";
import { Mux, type MuxError } from "@reintersect/effect/services";
import { Chunk, Duration, Effect, Match, Option, Schema, Stream } from "effect";

export const FRAME_FETCH_TIMEOUT = Duration.seconds(4);
export const RENDITION_FETCH_TIMEOUT = Duration.minutes(2);
export const MAX_FRAME_BYTES = 1024 * 1024;

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;

export class VideoMediaError extends Schema.TaggedError<VideoMediaError>()("VideoMediaError", {
  reason: Schema.Literal("Timeout", "NotFound", "TooLarge", "Unavailable"),
  message: Schema.String,
}) {}

export type VideoFrameWidth = 160 | 320 | 640 | 1920;

export interface FetchFrameOptions {
  readonly playbackId: string;
  readonly timeMs: number;
  readonly width: VideoFrameWidth;
}

export interface FetchRenditionOptions {
  readonly playbackId: string;
  readonly maxBytes: number;
}

interface DownloadOptions {
  readonly signedUrl: Effect.Effect<string, MuxError>;
  readonly maxBytes: number;
  readonly timeout: Duration.Duration;
}

const tooLarge = () =>
  new VideoMediaError({ reason: "TooLarge", message: "The video media exceeds the size limit" });

const unavailable = () =>
  new VideoMediaError({ reason: "Unavailable", message: "The video media is unavailable" });

const timedOut = () =>
  new VideoMediaError({ reason: "Timeout", message: "The video media did not arrive in time" });

const declaresMoreThan = (response: HttpClientResponse.HttpClientResponse, maxBytes: number) =>
  Option.fromNullable(response.headers["content-length"]).pipe(
    Option.map(Number),
    Option.exists((declared) => declared > maxBytes),
  );

const readCapped = (response: HttpClientResponse.HttpClientResponse, maxBytes: number) =>
  response.stream.pipe(
    Stream.mapAccumEffect(0, (total, chunk) =>
      Effect.if(total + chunk.byteLength > maxBytes, {
        onTrue: () => Effect.fail(tooLarge()),
        onFalse: () => Effect.succeed([total + chunk.byteLength, chunk] as const),
      }),
    ),
    Stream.runCollect,
    Effect.map((chunks) => Buffer.concat(Chunk.toReadonlyArray(chunks))),
  );

const readBody = (response: HttpClientResponse.HttpClientResponse, maxBytes: number) =>
  Match.value(response.status).pipe(
    Match.when(HTTP_NOT_FOUND, () =>
      Effect.fail(
        new VideoMediaError({ reason: "NotFound", message: "The video media was not found" }),
      ),
    ),
    Match.when(HTTP_OK, () =>
      Effect.if(declaresMoreThan(response, maxBytes), {
        onTrue: () => Effect.fail(tooLarge()),
        onFalse: () => readCapped(response, maxBytes),
      }),
    ),
    Match.orElse(() => Effect.fail(unavailable())),
  );

export class VideoMedia extends Effect.Service<VideoMedia>()(
  "@reintersect/background-jobs/VideoMedia",
  {
    effect: Effect.gen(function* () {
      const mux = yield* Mux;
      const httpClient = yield* HttpClient.HttpClient;

      const signedUrlClient = HttpClient.withTracerDisabledWhen(httpClient, () => true);

      const download = ({ signedUrl, maxBytes, timeout }: DownloadOptions) =>
        signedUrl.pipe(
          Effect.flatMap((url) => signedUrlClient.get(url)),
          Effect.flatMap((response) => readBody(response, maxBytes)),
          Effect.tap((bytes) => Effect.annotateCurrentSpan("video.bytes", bytes.byteLength)),
          Effect.catchTags({
            MuxError: () => Effect.fail(unavailable()),
            RequestError: () => Effect.fail(unavailable()),
            ResponseError: () => Effect.fail(unavailable()),
          }),
          Effect.timeoutFail({ duration: timeout, onTimeout: timedOut }),
        );

      const fetchFrame = Effect.fn("videoMedia.fetchFrame")(function* ({
        playbackId,
        timeMs,
        width,
      }: FetchFrameOptions) {
        yield* Effect.annotateCurrentSpan({
          "video.playback_id": playbackId,
          "video.time_ms": timeMs,
          "video.width": width,
        });

        return yield* download({
          signedUrl: mux.signedThumbnailUrl({
            playbackId,
            timeSeconds: Math.floor(timeMs / 1000),
            width,
            format: "jpg",
          }),
          maxBytes: MAX_FRAME_BYTES,
          timeout: FRAME_FETCH_TIMEOUT,
        });
      });

      const fetchRendition = Effect.fn("videoMedia.fetchRendition")(function* ({
        playbackId,
        maxBytes,
      }: FetchRenditionOptions) {
        yield* Effect.annotateCurrentSpan("video.playback_id", playbackId);

        return yield* download({
          signedUrl: mux.signedStaticRenditionUrl({ playbackId }),
          maxBytes,
          timeout: RENDITION_FETCH_TIMEOUT,
        });
      });

      return { fetchFrame, fetchRendition };
    }),
    dependencies: [FetchHttpClient.layer],
    accessors: true,
  },
) {}
