import { RateLimiter } from "@effect/experimental";
import { HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import {
  attachmentVariantKey,
  isTransformableMimeType,
  LADDER_REVISION,
  modelInputWidth,
} from "@reintersect/effect/imageVariants";
import { S3Service } from "@reintersect/effect/services";
import { AssetThumbnailSigningSecret, verifyAssetThumbnailToken } from "@reintersect/effect/utils";
import { Duration, Effect, Option } from "effect";

const ASSET_THUMBNAIL_RATE_LIMIT = 120;
const ASSET_THUMBNAIL_RATE_WINDOW = Duration.minutes(1);
const ASSET_THUMBNAIL_CACHE_CONTROL = `public, max-age=${Duration.toSeconds(Duration.days(365))}, immutable`;

const notFound = HttpServerResponse.empty({ status: 404 });
const rateLimited = HttpServerResponse.empty({ status: 429 });

const serveAssetThumbnail = Effect.gen(function* () {
  const ratelimiter = yield* RateLimiter.RateLimiter;
  const db = yield* PrismaService;
  const { readFile } = yield* S3Service;
  const secret = yield* Effect.orDie(AssetThumbnailSigningSecret);
  const { fileUploadId, token } = yield* HttpLayerRouter.params;

  if (fileUploadId === undefined || token === undefined) return notFound;

  yield* Effect.annotateCurrentSpan({ fileUploadId });

  if (!verifyAssetThumbnailToken({ secret, fileUploadId, token })) return notFound;

  const exceeded = yield* ratelimiter
    .consume({
      key: `files::thumb::${fileUploadId}`,
      limit: ASSET_THUMBNAIL_RATE_LIMIT,
      window: ASSET_THUMBNAIL_RATE_WINDOW,
      tokens: 1,
      onExceeded: "fail",
      algorithm: "token-bucket",
    })
    .pipe(
      Effect.as(false),
      Effect.catchIf(
        (error) => error.reason === "Exceeded",
        () => Effect.succeed(true),
      ),
    );

  if (exceeded) return rateLimited;

  const file = yield* db.fileUpload
    .findFirst({
      where: { id: fileUploadId, status: "Uploaded" },
      select: {
        mimeType: true,
        width: true,
        transformStatus: true,
        transformRevision: true,
        derivative: { select: { thumbnailKey: true } },
        member: { select: { organizationId: true } },
      },
    })
    .pipe(Effect.andThen(Option.fromNullable));
  const thumbnailKey = yield* Option.fromNullable(file.derivative?.thumbnailKey).pipe(
    Option.orElse(() =>
      Option.fromNullable(file.width).pipe(
        Option.filter(
          (width) =>
            width > 0 &&
            isTransformableMimeType(file.mimeType) &&
            file.transformStatus === "Completed" &&
            file.transformRevision === LADDER_REVISION,
        ),
        Option.map((width) =>
          attachmentVariantKey({
            orgId: file.member.organizationId,
            fileUploadId,
            width: modelInputWidth(width),
            format: "jpeg",
          }),
        ),
      ),
    ),
  );

  const bytes = yield* readFile({ bucket: "aphrodite", key: thumbnailKey });

  return HttpServerResponse.uint8Array(bytes, {
    contentType: "image/jpeg",
    headers: {
      "Cache-Control": ASSET_THUMBNAIL_CACHE_CONTROL,
      "Content-Length": String(bytes.byteLength),
    },
  });
}).pipe(
  Effect.catchTags({
    NoSuchElementException: () => Effect.succeed(notFound),
    S3Error: (error) =>
      error.cause._tag === "MissingObjectCause" ? Effect.succeed(notFound) : Effect.die(error),
  }),
  Effect.orDie,
);

export const AssetThumbnailRoute = HttpLayerRouter.route(
  "GET",
  "/asset/thumb/:fileUploadId/:token",
  serveAssetThumbnail.pipe(Effect.withSpan("asset.thumbnail")),
);
