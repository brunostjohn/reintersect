import type { VariantSelector } from "#utils/assetVariants";
import type { ViewFileRow } from "./viewFiles";
import type { ViewVisibility } from "./viewVisibility";
import { HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { verifyViewAssetKey } from "@reintersect/effect/utils";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Duration, Effect, HashMap, Option, pipe } from "effect";
import { DbError } from "#errors/index";
import { imageRouteSource, missingRenderedImage, presignUploadInline } from "#routes/assetFile";
import { clientAddress } from "#routes/calls/rateLimits";
import { assetResponse, presignAssetObject } from "#utils/assetPresign";
import { requestedVariantSelector, resolveAttachmentVariant } from "#utils/assetVariants";
import { issueFileDownloadUrl } from "#utils/fileDownload";
import { READ_ONLY_LINK_CONNECTION_WHERE } from "./link";
import { consumeConnectBudget } from "./rateLimit";
import { loadVisibleBlockFiles } from "./viewBlockFiles";
import { rejectInvalidViewKey, VIEW_LINK_PEERS, viewLinkState } from "./viewContext";
import { loadVisibleFiles } from "./viewFiles";

export const CONNECT_VIEW_ASSET_VIEWER_RATE_LIMIT = 600;

export const CONNECT_VIEW_ASSET_RATE_LIMIT = 6000;

const CONNECT_VIEW_ASSET_RATE_WINDOW = Duration.minutes(1);

const CONNECT_VIEW_DOWNLOAD_CACHE_CONTROL = `private, max-age=${Duration.toSeconds(Duration.hours(1))}`;

const MUX_BUCKET = "mux";

export const assetNotFound = () => new NotFoundError({ message: "Asset not found" });

const loadAssetScope = Effect.fn("connect.view.assetScope")(function* (connectionId: string) {
  const db = yield* PrismaService;

  const host = yield* db.teamConnectionPeer
    .findFirst({
      where: { connectionId, role: "host", connection: READ_ONLY_LINK_CONNECTION_WHERE },
      select: {
        status: true,
        disconnectedAt: true,
        team: { select: { id: true, orgId: true } },
        connection: {
          select: {
            status: true,
            revokedAt: true,
            secret: { select: { linkNonce: true } },
            peers: VIEW_LINK_PEERS,
          },
        },
      },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the shared circle" })));

  return pipe(
    Option.fromNullable(host),
    Option.flatMap((row) =>
      Option.all({
        row: Option.some(row),
        team: Option.fromNullable(row.team),
        secret: Option.fromNullable(row.connection.secret),
      }),
    ),
    Option.map(({ row, team, secret }) => ({
      visibility: {
        teamId: team.id,
        until: viewLinkState({ connection: row.connection, host: row, peers: row.connection.peers })
          .endedAt,
        publicPostId: Option.none<string>(),
      } satisfies ViewVisibility,
      orgId: team.orgId,
      linkNonce: secret.linkNonce,
    })),
  );
});

const downloadResponse = Effect.fn("connect.view.assetDownload")(function* (file: ViewFileRow) {
  const { url } = yield* issueFileDownloadUrl({ file });

  return HttpServerResponse.redirect(url, {
    status: 302,
    headers: { "Cache-Control": CONNECT_VIEW_DOWNLOAD_CACHE_CONTROL },
  });
});

interface AssetResponseOptions {
  readonly file: ViewFileRow;
  readonly query: string | undefined;
}

const fileResponse = Effect.fn("connect.view.assetFile")(function* ({
  file,
  query,
}: AssetResponseOptions) {
  if (file.bucket === MUX_BUCKET) return yield* assetNotFound();

  const url = yield* presignUploadInline(file);

  return assetResponse({ url, pending: false, query });
});

interface VariantResponseOptions extends AssetResponseOptions {
  readonly selector: Option.Option<VariantSelector>;
}

const variantResponse = Effect.fn("connect.view.assetVariant")(function* ({
  file,
  query,
  selector,
}: VariantResponseOptions) {
  const source = imageRouteSource(file);

  if (source === "unsupported") return yield* assetNotFound();

  const resolved = yield* resolveAttachmentVariant({
    fileUpload: file,
    orgId: file.member.organizationId,
    selector,
  });

  if (source === "rendered" && resolved.original) return yield* missingRenderedImage;

  const url = yield* presignAssetObject({
    key: resolved.key,
    bucket: resolved.bucket,
    fileName: resolved.original ? file.fileName : undefined,
  });

  return assetResponse({ url, pending: resolved.pending, query });
});

const inlineResponse = Effect.fn("connect.view.assetInline")(function* ({
  file,
  query,
}: AssetResponseOptions) {
  const selector = yield* requestedVariantSelector(query);

  return yield* Option.match(selector, {
    onNone: () => fileResponse({ file, query }),
    onSome: () => variantResponse({ file, query, selector }),
  });
});

export interface OpenViewAssetGateOptions {
  readonly connectionId: string;
  readonly verify: (linkNonce: string) => boolean;
}

export const openViewAssetGate = Effect.fn("connect.view.assetGate")(function* ({
  connectionId,
  verify,
}: OpenViewAssetGateOptions) {
  const scope = Option.filter(yield* loadAssetScope(connectionId), ({ linkNonce }) =>
    verify(linkNonce),
  );

  if (Option.isNone(scope)) return yield* rejectInvalidViewKey(connectionId);

  const viewer = yield* clientAddress;

  yield* consumeConnectBudget({
    key: `connect::view-asset-viewer::${connectionId}::${hashSecret(viewer)}`,
    limit: CONNECT_VIEW_ASSET_VIEWER_RATE_LIMIT,
    window: CONNECT_VIEW_ASSET_RATE_WINDOW,
  });
  yield* consumeConnectBudget({
    key: `connect::view-asset::${connectionId}`,
    limit: CONNECT_VIEW_ASSET_RATE_LIMIT,
    window: CONNECT_VIEW_ASSET_RATE_WINDOW,
  });

  return scope.value;
});

export const viewAssetQuery = (url: string) =>
  pipe(
    Option.liftPredicate(url.indexOf("?"), (index) => index >= 0),
    Option.map((index) => url.slice(index + 1)),
    Option.getOrUndefined,
  );

export interface ViewAssetTarget {
  readonly connectionId: string;
  readonly key: string;
  readonly fileId: string;
}

export const serveViewAsset = Effect.fn("connect.view.asset")(function* ({
  connectionId,
  key,
  fileId,
}: ViewAssetTarget) {
  const request = yield* HttpServerRequest.HttpServerRequest;

  yield* Effect.annotateCurrentSpan({ "connect.connectionId": connectionId, "asset.id": fileId });

  const scope = yield* openViewAssetGate({
    connectionId,
    verify: (linkNonce) => verifyViewAssetKey({ nonce: linkNonce, fileId, key }),
  });

  const visible = { visibility: scope.visibility, orgId: scope.orgId, fileIds: [fileId] };
  const { file } = yield* loadVisibleFiles(visible).pipe(
    Effect.flatMap((files) => HashMap.get(files, fileId)),
    Effect.catchTag("NoSuchElementException", () =>
      Effect.flatMap(loadVisibleBlockFiles(visible), (files) => HashMap.get(files, fileId)),
    ),
    Effect.catchTag("NoSuchElementException", () => Effect.fail(assetNotFound())),
  );
  const query = viewAssetQuery(request.url);

  const response = yield* Effect.if(new URLSearchParams(query).get("download") === "1", {
    onTrue: () => downloadResponse(file),
    onFalse: () => inlineResponse({ file, query }),
  });

  return HttpServerResponse.setHeader(response, "Vary", "Origin");
});
