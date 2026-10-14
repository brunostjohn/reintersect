import type { ScreenStudioMedia } from "#routes/screenStudio/shares";
import type { ViewVisibility } from "./viewVisibility";
import { HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { verifyViewItemMediaKey } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe } from "effect";
import { DbError } from "#errors/index";
import { ScreenStudioShares, screenStudioRedirect } from "#routes/screenStudio/shares";
import { assetResponse, presignAssetObject } from "#utils/assetPresign";
import { requestedVariantSelector, resolveLinkImageVariant } from "#utils/assetVariants";
import { assetNotFound, openViewAssetGate, viewAssetQuery } from "./viewAsset";
import { screenStudioShareIdsOf, webLinksOf } from "./viewNodes";
import { visibleCommentWhere, visiblePostsWhere } from "./viewVisibility";

const VIEW_LINK_IMAGE_BUCKET = "aphrodite";

interface ViewItemContentOptions {
  readonly visibility: ViewVisibility;
  readonly itemId: string;
}

const loadVisibleItemContent = Effect.fn("connect.view.itemContent")(function* ({
  visibility,
  itemId,
}: ViewItemContentOptions) {
  const db = yield* PrismaService;

  const [post, reply] = yield* Effect.all(
    [
      db.teamMessageBoardPost.findFirst({
        where: { id: itemId, ...visiblePostsWhere(visibility) },
        select: { content: true },
      }),
      db.teamMessageBoardPostComment.findFirst({
        where: { id: itemId, ...visibleCommentWhere(visibility) },
        select: { content: true },
      }),
    ],
    { concurrency: 2 },
  ).pipe(Effect.mapError(() => new DbError({ message: "Failed to load the shared item" })));

  return pipe(
    Option.fromNullable(post),
    Option.orElse(() => Option.fromNullable(reply)),
    Option.map(({ content }) => content),
  );
});

export interface ViewScreenStudioTarget {
  readonly connectionId: string;
  readonly key: string;
  readonly itemId: string;
  readonly shareId: string;
  readonly media: ScreenStudioMedia;
}

export const serveViewScreenStudio = Effect.fn("connect.view.screenStudio")(function* ({
  connectionId,
  key,
  itemId,
  shareId,
  media,
}: ViewScreenStudioTarget) {
  const shares = yield* ScreenStudioShares;

  yield* Effect.annotateCurrentSpan({
    "connect.connectionId": connectionId,
    "connect.itemId": itemId,
    shareId,
    media,
  });

  const scope = yield* openViewAssetGate({
    connectionId,
    verify: (linkNonce) =>
      verifyViewItemMediaKey({
        nonce: linkNonce,
        kind: "screen-studio",
        itemId,
        mediaId: shareId,
        key,
      }),
  });

  yield* loadVisibleItemContent({ visibility: scope.visibility, itemId }).pipe(
    Effect.filterOrFail(
      Option.exists((content) => Array.contains(screenStudioShareIdsOf(content), shareId)),
      assetNotFound,
    ),
  );

  const url = yield* shares.mediaUrl(shareId, media);

  return HttpServerResponse.setHeader(screenStudioRedirect(url), "Vary", "Origin");
});

export interface ViewLinkImageTarget {
  readonly connectionId: string;
  readonly key: string;
  readonly itemId: string;
  readonly webPageId: string;
}

export const serveViewLinkImage = Effect.fn("connect.view.linkImage")(function* ({
  connectionId,
  key,
  itemId,
  webPageId,
}: ViewLinkImageTarget) {
  const db = yield* PrismaService;
  const request = yield* HttpServerRequest.HttpServerRequest;

  yield* Effect.annotateCurrentSpan({
    "connect.connectionId": connectionId,
    "connect.itemId": itemId,
    "link.webPageId": webPageId,
  });

  const scope = yield* openViewAssetGate({
    connectionId,
    verify: (linkNonce) =>
      verifyViewItemMediaKey({
        nonce: linkNonce,
        kind: "link-image",
        itemId,
        mediaId: webPageId,
        key,
      }),
  });

  const externalRefs = yield* loadVisibleItemContent({ visibility: scope.visibility, itemId }).pipe(
    Effect.map(
      Option.match({
        onNone: Array.empty<string>,
        onSome: (content) => Array.map(webLinksOf(content), ({ externalRef }) => externalRef),
      }),
    ),
    Effect.filterOrFail(Array.isNonEmptyReadonlyArray, assetNotFound),
  );
  const image = yield* db.connectorResource
    .findFirst({
      where: {
        organizationId: scope.orgId,
        provider: "Web",
        goneAt: null,
        webPageId,
        externalRef: { in: Array.dedupe(externalRefs) },
      },
      select: {
        webPage: { select: { imageKey: true, imageWidth: true, imageTransformedAt: true } },
      },
    })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the shared link image" })),
      Effect.andThen((resource) => Option.fromNullable(resource?.webPage)),
      Effect.andThen(({ imageKey, ...page }) =>
        Option.map(Option.fromNullable(imageKey), (stored) => ({ ...page, imageKey: stored })),
      ),
      Effect.catchTag("NoSuchElementException", () => Effect.fail(assetNotFound())),
    );
  const query = viewAssetQuery(request.url);
  const selector = yield* requestedVariantSelector(query);
  const resolved = resolveLinkImageVariant({ ...image, selector });

  const url = yield* presignAssetObject({ key: resolved.key, bucket: VIEW_LINK_IMAGE_BUCKET });

  return HttpServerResponse.setHeader(
    assetResponse({ url, pending: resolved.pending, query }),
    "Vary",
    "Origin",
  );
});
