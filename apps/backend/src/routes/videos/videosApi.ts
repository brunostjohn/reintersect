import type { VideoPlayback, VideoTranscript } from "#schema/video";
import { RateLimiter } from "@effect/experimental";
import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { NotFoundError, RateLimitError } from "@reintersect/effect/errors";
import { Mux } from "@reintersect/effect/services";
import { Duration, Effect, Layer, Option } from "effect";
import { Api } from "#api";
import { CurrentPaid, PaidMiddlewareLive } from "#middleware/index";
import { loadAccessibleVideoAsset } from "./access";
import { withVideoInfrastructureErrors } from "./errors";

export const VIDEO_PLAYBACK_REQUESTS_PER_WINDOW = 600;

export const VIDEO_PLAYBACK_WINDOW = Duration.hours(1);

export const VIDEO_THUMBNAIL_REQUESTS_PER_WINDOW = 120;

export const VIDEO_THUMBNAIL_WINDOW = Duration.minutes(1);

const THUMBNAIL_CACHE_CONTROL = `private, max-age=${Duration.toSeconds(Duration.hours(1))}`;

const TRANSCRIPT_CACHE_CONTROL = `private, max-age=${Duration.toSeconds(Duration.minutes(1))}`;

const NO_STORE = "private, no-store";

const THUMBNAIL_WIDTHS = { "160": 160, "320": 320, "640": 640 } as const;

interface ConsumeVideoRequestOptions {
  readonly key: string;
  readonly limit: number;
  readonly window: Duration.Duration;
}

const consumeVideoRequest = Effect.fn("videos.consumeRequest")(function* (
  options: ConsumeVideoRequestOptions,
) {
  const ratelimiter = yield* RateLimiter.RateLimiter;

  yield* ratelimiter
    .consume({ ...options, onExceeded: "fail" })
    .pipe(Effect.mapError((error) => new RateLimitError({ message: error.message })));
});

export const VideosApiLive = HttpApiBuilder.group(Api, "Videos", (handlers) =>
  handlers
    .handle(
      "getVideoPlayback",
      Effect.fn("videos.getPlayback")(function* ({ path: { fileUploadId } }) {
        const { member } = yield* CurrentPaid;
        const mux = yield* Mux;

        yield* consumeVideoRequest({
          key: `video::playback::${member.id}`,
          limit: VIDEO_PLAYBACK_REQUESTS_PER_WINDOW,
          window: VIDEO_PLAYBACK_WINDOW,
        });

        const asset = yield* loadAccessibleVideoAsset({ fileUploadId, memberId: member.id });

        const signed = yield* Option.fromNullable(asset.playbackId).pipe(
          Option.filter(() => asset.status === "Ready"),
          Option.match({
            onNone: () => Effect.succeed(Option.none()),
            onSome: (playbackId) => mux.signPlayback({ playbackId }).pipe(Effect.map(Option.some)),
          }),
        );

        const response = {
          status: asset.status,
          playbackId: asset.playbackId,
          tokens: Option.getOrNull(
            Option.map(signed, ({ playback, thumbnail, storyboard }) => ({
              playback,
              thumbnail,
              storyboard,
            })),
          ),
          expiresAt: Option.getOrNull(Option.map(signed, ({ expiresAtMs }) => expiresAtMs)),
          durationMs: asset.durationMs,
          aspectRatio: asset.aspectRatio,
        } satisfies VideoPlayback;

        return HttpServerResponse.unsafeJson(response, {
          headers: { "Cache-Control": NO_STORE },
        });
      }, withVideoInfrastructureErrors),
    )
    .handle(
      "getVideoTranscript",
      Effect.fn("videos.getTranscript")(function* ({ path: { fileUploadId } }) {
        const { member } = yield* CurrentPaid;
        const db = yield* PrismaService;

        const asset = yield* loadAccessibleVideoAsset({ fileUploadId, memberId: member.id });

        const cues = yield* Effect.if(asset.transcriptStatus === "Ready", {
          onTrue: () =>
            db.videoAssetTranscriptCue.findMany({
              where: { fileUploadId },
              orderBy: { seq: "asc" },
              select: { seq: true, startMs: true, endMs: true, text: true },
            }),
          onFalse: () => Effect.succeed([]),
        });

        const transcript = {
          transcriptStatus: asset.transcriptStatus,
          cues,
        } satisfies VideoTranscript;

        return HttpServerResponse.unsafeJson(transcript, {
          headers: { "Cache-Control": TRANSCRIPT_CACHE_CONTROL },
        });
      }, withVideoInfrastructureErrors),
    )
    .handle(
      "getVideoThumbnail",
      Effect.fn("videos.getThumbnail")(function* ({ path: { fileUploadId }, urlParams }) {
        const { member } = yield* CurrentPaid;
        const mux = yield* Mux;

        yield* consumeVideoRequest({
          key: `video::thumbnail::${member.id}`,
          limit: VIDEO_THUMBNAIL_REQUESTS_PER_WINDOW,
          window: VIDEO_THUMBNAIL_WINDOW,
        });

        const asset = yield* loadAccessibleVideoAsset({ fileUploadId, memberId: member.id });

        const playbackId = yield* Option.fromNullable(asset.playbackId).pipe(
          Option.filter(() => asset.status === "Ready"),
          Effect.orElseFail(() => new NotFoundError({ message: "Video thumbnail not found" })),
        );

        const lastSecond = Math.floor((asset.durationMs ?? 0) / 1000);

        const timeSeconds = Option.fromNullable(urlParams.time).pipe(
          Option.filter((time) => !Number.isNaN(time)),
          Option.map((time) => Math.floor(Math.min(Math.max(time, 0), lastSecond))),
          Option.getOrElse(() => 0),
        );

        const url = yield* mux.signedThumbnailUrl({
          playbackId,
          timeSeconds,
          width: THUMBNAIL_WIDTHS[urlParams.width ?? "640"],
          format: "jpg",
        });

        if (urlParams.redirect === "false") {
          return HttpServerResponse.unsafeJson({ url }, { headers: { "Cache-Control": NO_STORE } });
        }

        return HttpServerResponse.redirect(url, {
          status: 302,
          headers: { "Cache-Control": THUMBNAIL_CACHE_CONTROL },
        });
      }, withVideoInfrastructureErrors),
    ),
).pipe(Layer.provide(PaidMiddlewareLive));
