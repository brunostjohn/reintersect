import { HttpApiBuilder, HttpServerRequest } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { Effect, Layer, Option } from "effect";
import { Api } from "#api";
import { DbError } from "#errors/index";
import { CurrentOrgAndMember, OrgMiddlewareLive } from "#middleware/index";
import { assetResponse, presignAssetObject } from "#utils/assetPresign";
import {
  requestedVariantSelector,
  resolveFaviconVariant,
  resolveLinkImageVariant,
} from "#utils/assetVariants";

const LINK_ASSET_BUCKET = "aphrodite";

const linkAssetNotFound = () => Effect.fail(new NotFoundError({ message: "Asset not found" }));

const requestedLinkAsset = Effect.fn("linkAssets.requestedLinkAsset")(function* (prefix: string) {
  const request = yield* HttpServerRequest.HttpServerRequest;

  const [rawPath = "", query] = request.url.split("?");
  const [id] = rawPath.replace(prefix, "").split("/");

  if (!id) return yield* linkAssetNotFound();

  return { id, query };
});

export const LinkAssetsApiLive = HttpApiBuilder.group(Api, "LinkAssets", (handlers) =>
  handlers
    .handle(
      "getLinkImage",
      Effect.fn("linkAssets.getLinkImage")(function* () {
        const { org } = yield* CurrentOrgAndMember;
        const db = yield* PrismaService;

        const { id: webPageId, query } = yield* requestedLinkAsset("/link/image/");

        yield* Effect.annotateCurrentSpan("link.webPageId", webPageId);

        const image = yield* db.connectorResource
          .findFirst({
            where: { organizationId: org.id, provider: "Web", webPageId },
            select: {
              webPage: {
                select: { imageKey: true, imageWidth: true, imageTransformedAt: true },
              },
            },
          })
          .pipe(
            Effect.mapError((error) => new DbError({ message: error.message })),
            Effect.andThen((resource) => Option.fromNullable(resource?.webPage)),
            Effect.andThen(({ imageKey, ...webPage }) =>
              Option.map(Option.fromNullable(imageKey), (key) => ({ ...webPage, imageKey: key })),
            ),
            Effect.catchTag("NoSuchElementException", linkAssetNotFound),
          );
        const selector = yield* requestedVariantSelector(query);
        const resolved = resolveLinkImageVariant({ ...image, selector });

        const url = yield* presignAssetObject({ key: resolved.key, bucket: LINK_ASSET_BUCKET });

        return assetResponse({ url, pending: resolved.pending, query });
      }),
    )
    .handle(
      "getLinkFavicon",
      Effect.fn("linkAssets.getLinkFavicon")(function* () {
        const db = yield* PrismaService;

        const { id: faviconId, query } = yield* requestedLinkAsset("/link/favicon/");

        yield* Effect.annotateCurrentSpan("link.faviconId", faviconId);

        const favicon = yield* db.webFavicon
          .findUnique({
            where: { id: faviconId },
            select: { iconKey: true, width: true, transformedAt: true },
          })
          .pipe(
            Effect.mapError((error) => new DbError({ message: error.message })),
            Effect.andThen(Option.fromNullable),
            Effect.andThen(({ iconKey, ...icon }) =>
              Option.map(Option.fromNullable(iconKey), (key) => ({ ...icon, iconKey: key })),
            ),
            Effect.catchTag("NoSuchElementException", linkAssetNotFound),
          );
        const selector = yield* requestedVariantSelector(query);
        const resolved = resolveFaviconVariant({ ...favicon, selector });

        const url = yield* presignAssetObject({ key: resolved.key, bucket: LINK_ASSET_BUCKET });

        return assetResponse({ url, pending: resolved.pending, query });
      }),
    ),
).pipe(Layer.provide(OrgMiddlewareLive));
