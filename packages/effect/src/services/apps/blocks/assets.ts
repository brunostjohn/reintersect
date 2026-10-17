import type {
  IntegrationBlockAssetRequest,
  IntegrationBlockAssetStoreService,
  IntegrationBlockImageTransformsService,
  IntegrationBlockStoredImage,
} from "./types";
import { createHash } from "node:crypto";
import { PrismaService } from "@reintersect/database";
import { Array, Context, Effect, Layer, Option } from "effect";
import { LinkFetcher } from "#services/linkFetch/service";
import { S3Service } from "#services/s3/service";
import {
  INTEGRATION_BLOCK_IMAGE_BUCKET,
  INTEGRATION_BLOCK_IMAGE_MAX_BYTES,
  INTEGRATION_BLOCK_IMAGE_MAX_DIMENSION,
  INTEGRATION_BLOCK_IMAGE_MIME_TYPES,
  INTEGRATION_BLOCK_IMAGE_TIMEOUT,
} from "./constants";
import { imageDimensions } from "./imageSize";

export class IntegrationBlockAssetStore extends Context.Tag(
  "@reintersect/effect/IntegrationBlockAssetStore",
)<IntegrationBlockAssetStore, IntegrationBlockAssetStoreService>() {}

export class IntegrationBlockImageTransforms extends Context.Tag(
  "@reintersect/effect/IntegrationBlockImageTransforms",
)<IntegrationBlockImageTransforms, IntegrationBlockImageTransformsService>() {}

const mediaTypeOf = (contentType: string) => (contentType.split(";")[0] ?? "").trim().toLowerCase();

const objectKeyOf = ({ organizationId, blockId, url }: IntegrationBlockAssetRequest) =>
  `${organizationId}/integration-blocks/${blockId}/${createHash("sha256").update(url).digest("hex")}`;

const withinDimensions = ({ width, height }: { readonly width: number; readonly height: number }) =>
  width > 0 &&
  height > 0 &&
  width <= INTEGRATION_BLOCK_IMAGE_MAX_DIMENSION &&
  height <= INTEGRATION_BLOCK_IMAGE_MAX_DIMENSION;

export const IntegrationBlockAssetStoreLive = Layer.effect(
  IntegrationBlockAssetStore,
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const fetcher = yield* LinkFetcher;
    const s3 = yield* S3Service;
    const transforms = yield* IntegrationBlockImageTransforms;

    const fetchAccepted = Effect.fn("integrationBlockAssets.fetch")(function* (url: string) {
      const fetched = yield* fetcher.fetchImage(url, {
        maxBytes: INTEGRATION_BLOCK_IMAGE_MAX_BYTES,
      });
      const mediaType = mediaTypeOf(fetched.contentType);
      const dimensions = Option.filter(imageDimensions(fetched.bytes, mediaType), withinDimensions);

      yield* Effect.annotateCurrentSpan({ mediaType, accepted: Option.isSome(dimensions) });

      return Option.map(
        Option.filter(dimensions, () =>
          Array.contains(INTEGRATION_BLOCK_IMAGE_MIME_TYPES, mediaType),
        ),
        (size) => ({ bytes: fetched.bytes, mediaType, ...size }),
      );
    });

    const upload = Effect.fn("integrationBlockAssets.upload")(function* (
      request: IntegrationBlockAssetRequest,
      objectUrl: string,
    ) {
      const accepted = yield* fetchAccepted(request.url);

      return yield* Effect.transposeMapOption(accepted, ({ bytes, mediaType, width, height }) =>
        s3
          .uploadFile({
            bucket: INTEGRATION_BLOCK_IMAGE_BUCKET,
            key: objectUrl,
            file: bytes,
            contentType: mediaType,
            contentLength: bytes.byteLength,
          })
          .pipe(
            Effect.andThen(
              db.fileUpload.create({
                data: {
                  fileName: `image.${mediaType.slice("image/".length)}`,
                  mimeType: mediaType,
                  fileSize: bytes.byteLength,
                  memberId: request.ownerMemberId,
                  uploadLocation: "IntegrationBlock",
                  locationId: request.blockId,
                  bucket: INTEGRATION_BLOCK_IMAGE_BUCKET,
                  objectUrl,
                  status: "Uploaded",
                  transformStatus: "Pending",
                  width,
                  height,
                },
                select: { id: true },
              }),
            ),
            Effect.map(({ id }) => ({ id, created: true })),
          ),
      );
    });

    return {
      store: Effect.fn("integrationBlockAssets.store")(
        function* (request: IntegrationBlockAssetRequest) {
          const objectUrl = objectKeyOf(request);
          const existing = yield* db.fileUpload.findFirst({
            where: {
              bucket: INTEGRATION_BLOCK_IMAGE_BUCKET,
              objectUrl,
              uploadLocation: "IntegrationBlock",
              locationId: request.blockId,
              status: "Uploaded",
            },
            select: { id: true },
          });

          return yield* Option.match(Option.fromNullable(existing), {
            onNone: () => upload(request, objectUrl),
            onSome: ({ id }) => Effect.succeedSome({ id, created: false }),
          });
        },
        (effect, request) =>
          effect.pipe(
            Effect.timeoutTo({
              duration: INTEGRATION_BLOCK_IMAGE_TIMEOUT,
              onSuccess: (stored) => stored,
              onTimeout: () => Option.none<IntegrationBlockStoredImage>(),
            }),
            Effect.catchAll((error) =>
              Effect.logInfo("Dropped an integration block image", {
                blockId: request.blockId,
                reason: error._tag,
              }).pipe(Effect.as(Option.none<IntegrationBlockStoredImage>())),
            ),
            Effect.tap((stored) =>
              Option.match(stored, {
                onNone: () => Effect.void,
                onSome: ({ id, created }) => Effect.when(transforms.schedule(id), () => created),
              }),
            ),
            Effect.map(Option.map(({ id }) => id)),
          ),
      ),
    };
  }),
);
