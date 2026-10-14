import { HttpApiBuilder, HttpServerRequest } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { hasAccessToFile } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { Api } from "#api";
import { DbError, MemberHasNoAccessToAssetError } from "#errors/index";
import { CurrentOrgAndMember, OrgMiddlewareLive } from "#middleware/index";
import { imageRouteSource, missingRenderedImage, presignUploadInline } from "#routes/assetFile";
import { resolveGifImage } from "#routes/gifImage";
import { getMemberBanner } from "#routes/memberBanner";
import { assetResponse, presignAssetObject } from "#utils/assetPresign";
import {
  requestedVariantSelector,
  resolveAttachmentVariant,
  resolveBannerVariant,
} from "#utils/assetVariants";
import { prepareFileDownload } from "#utils/fileDownload";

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
    .handle("getMemberBanner", () => getMemberBanner)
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

        const source = imageRouteSource(imageUpload);

        if (source === "unsupported") {
          return yield* new MemberHasNoAccessToAssetError({
            message: "You do not have access to this asset",
          });
        }

        yield* hasAccessToFile({ fileId: imageUpload.id, memberId: member.id });

        const selector = yield* requestedVariantSelector(query);
        const resolved = yield* resolveAttachmentVariant({
          fileUpload: imageUpload,
          orgId: imageUpload.member.organizationId,
          selector,
        });

        if (source === "rendered" && resolved.original) return yield* missingRenderedImage;

        const url = yield* presignAssetObject({
          key: resolved.key,
          bucket: resolved.bucket,
          fileName: resolved.original ? imageUpload.fileName : undefined,
        });

        return assetResponse({ url, pending: resolved.pending, query });
      }),
    )
    .handle(
      "getFile",
      Effect.fn("asset.getFile")(function* () {
        const { member } = yield* CurrentOrgAndMember;
        const request = yield* HttpServerRequest.HttpServerRequest;

        const [rawPath = "", query] = request.url.split("?");
        const [id] = rawPath.replace("/asset/file/", "").split("/");

        yield* Effect.annotateCurrentSpan("asset.id", id);

        if (!id) {
          return yield* new NotFoundError({ message: "Asset not found" });
        }

        const file = yield* prepareFileDownload({ fileId: id, memberId: member.id });
        const url = yield* presignUploadInline(file);

        return assetResponse({ url, pending: false, query });
      }),
    ),
).pipe(Layer.provide(OrgMiddlewareLive));
