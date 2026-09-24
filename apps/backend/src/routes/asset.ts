import { HttpApiBuilder, HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { hasAccessToFile, S3Service } from "@reintersect/effect/services";
import { Duration, Effect, Layer, Match, Option } from "effect";
import { Api } from "#api";
import { DbError, MemberHasNoAccessToAssetError } from "#errors/index";
import { CurrentOrgAndMember, OrgMiddlewareLive } from "#middleware/index";
import { resolveGifImage } from "#routes/gifImage";
import {
  requestedVariantSelector,
  resolveAttachmentVariant,
  resolveBannerVariant,
} from "#utils/assetVariants";

const ASSET_SIGNED_URL_EXPIRY = Duration.days(7);
const ASSET_CACHE_MAX_AGE = Duration.subtract(ASSET_SIGNED_URL_EXPIRY, Duration.hours(1));
const ASSET_CACHE_CONTROL = `private, max-age=${Duration.toSeconds(ASSET_CACHE_MAX_AGE)}`;
const PENDING_ASSET_CACHE_CONTROL = "private, no-store";

const wantsPresignedUrlJson = (query: string | undefined) =>
  new URLSearchParams(query).get("redirect") === "false";

interface AssetResponseOptions {
  readonly url: string;
  readonly pending: boolean;
  readonly query: string | undefined;
}

// Consumed by the dashboard service worker's asset image cache: a
// credentialed cors fetch may not follow the cross-origin 302 to R2, so the
// worker asks for the presigned URL as JSON and fetches the object itself.
const assetResponse = ({ url, pending, query }: AssetResponseOptions) => {
  if (wantsPresignedUrlJson(query)) {
    return HttpServerResponse.unsafeJson(
      { url, pending },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  return HttpServerResponse.redirect(url, {
    status: 302,
    headers: { "Cache-Control": pending ? PENDING_ASSET_CACHE_CONTROL : ASSET_CACHE_CONTROL },
  });
};

interface PresignAssetObjectOptions {
  readonly key: string;
  readonly bucket: string;
  readonly fileName?: string;
}

const presignAssetObject = Effect.fn("asset.presignAssetObject")(function* ({
  key,
  bucket,
  fileName,
}: PresignAssetObjectOptions) {
  const { agentAttachmentsBucket, getAgentAttachment, getFile } = yield* S3Service;

  yield* Effect.annotateCurrentSpan("asset.bucket", bucket);

  return yield* Match.value(bucket).pipe(
    Match.whenOr("apollo", "aphrodite", (cdn) =>
      getFile({
        key,
        cdn,
        fileName,
        expireIn: Duration.toSeconds(ASSET_SIGNED_URL_EXPIRY),
        cacheControl: ASSET_CACHE_CONTROL,
      }),
    ),
    Match.when(agentAttachmentsBucket, () =>
      getAgentAttachment(key, {
        fileName,
        expiresIn: Duration.toSeconds(ASSET_SIGNED_URL_EXPIRY),
      }),
    ),
    Match.orElse(() => Effect.fail(new NotFoundError({ message: "Asset not found" }))),
  );
});

const memberHasAccessToAsset = Effect.fn("asset.memberHasAccessToAsset")(
  function* (memberId: string, assetId: string) {
    const db = yield* PrismaService;

    const result = yield* db.teamMember
      .findFirst({
        where: {
          memberId,
          team: {
            image: assetId,
          },
        },
        select: { team: { select: { imageTransformedAt: true } } },
      })
      .pipe(
        Effect.mapError((e) => new DbError({ message: e.message })),
        Effect.andThen(Option.fromNullable),
        Effect.mapError(() => new NotFoundError({ message: "Asset not found" })),
      );

    return result;
  },
  Effect.onError((e) =>
    Effect.logError("Failed to handle asset.memberHasAccessToAsset", { cause: e }),
  ),
);

export const AssetApiLive = HttpApiBuilder.group(Api, "Assets", (handlers) =>
  handlers
    .handle("resolveGif", ({ urlParams }) =>
      resolveGifImage(urlParams.url).pipe(Effect.map((src) => ({ src }))),
    )
    .handle(
      "getBanner",
      Effect.fn("asset.getBanner")(function* () {
        const { member } = yield* CurrentOrgAndMember;
        const request = yield* HttpServerRequest.HttpServerRequest;

        // Strip query string before parsing the path to avoid it leaking into the key
        const [rawPath = "", query] = request.url.split("?");
        const key = rawPath.replace("/asset/banner/", "");

        const { team } = yield* memberHasAccessToAsset(member.id, key);
        const selector = yield* requestedVariantSelector(query);
        const resolved = resolveBannerVariant({
          imageKey: key,
          imageTransformedAt: team.imageTransformedAt,
          selector,
        });

        const url = yield* presignAssetObject({ key: resolved.key, bucket: resolved.bucket });

        return assetResponse({ url, pending: resolved.pending, query });
      }),
    )
    .handle(
      "getImage",
      Effect.fn("asset.getImage")(function* () {
        const { member } = yield* CurrentOrgAndMember;
        const db = yield* PrismaService;
        const request = yield* HttpServerRequest.HttpServerRequest;

        // Strip query string before parsing the path to avoid it leaking into the key
        const [rawPath = "", query] = request.url.split("?");
        const path = rawPath.replace("/asset/image/", "");
        const [id] = path.split("/");

        yield* Effect.annotateCurrentSpan("asset.id", id);

        if (!id) {
          return yield* new NotFoundError({ message: "Asset not found" });
        }

        const imageUpload = yield* db.fileUpload
          .findUnique({
            where: { id, status: "Uploaded" },
            include: { member: { select: { organizationId: true } } },
          })
          .pipe(
            Effect.mapError((error) => new DbError({ message: error.message })),
            Effect.andThen(Option.fromNullable),
            Effect.mapError(() => new NotFoundError({ message: "Asset not found" })),
          );

        if (!imageUpload.mimeType.startsWith("image/")) {
          return yield* new MemberHasNoAccessToAssetError({
            message: "You do not have access to this asset",
          });
        }

        yield* hasAccessToFile({ fileId: imageUpload.id, memberId: member.id });

        const selector = yield* requestedVariantSelector(query);
        const resolved = resolveAttachmentVariant({
          fileUpload: imageUpload,
          orgId: imageUpload.member.organizationId,
          selector,
        });

        const url = yield* presignAssetObject({
          key: resolved.key,
          bucket: resolved.bucket,
          fileName: resolved.original ? imageUpload.fileName : undefined,
        });

        return assetResponse({ url, pending: resolved.pending, query });
      }),
    ),
).pipe(Layer.provide(OrgMiddlewareLive));
