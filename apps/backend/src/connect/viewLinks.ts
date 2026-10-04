import type { Prisma } from "@reintersect/database/generatedClient";
import type {
  ConnectViewResources,
  ConnectViewWebPreview,
  ExternalReferenceDetails,
  WebReferenceDetails,
} from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ViewContext } from "./viewContext";
import { PrismaService } from "@reintersect/database";
import { LINK_IMAGE_WIDTHS } from "@reintersect/effect/imageVariants";
import { connectViewReferenceKey, referenceDetailsOfRecord } from "@reintersect/effect/schema";
import { viewAssetVariantPath, viewItemMediaPath } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe, Record } from "effect";
import { DbError } from "#errors/index";
import { screenStudioShareIdsOf, webLinksOf } from "./viewNodes";

const LINK_IMAGE_FORMATS = ["avif", "webp"] as const;

const LINK_IMAGE_MAX_WIDTH = Array.lastNonEmpty(LINK_IMAGE_WIDTHS);

const VIEW_LINK_RESOURCE_SELECT = {
  provider: true,
  externalRef: true,
  url: true,
  title: true,
  description: true,
  state: true,
  authorLogin: true,
  authorName: true,
  authorAvatarUrl: true,
  externalCreatedAt: true,
  externalUpdatedAt: true,
  details: true,
  syncedAt: true,
} satisfies Prisma.ConnectorResourceSelect;

export interface ViewLinkItem {
  readonly id: string;
  readonly content: JSONContent;
}

export interface ViewLinkResourcesOptions {
  readonly context: ViewContext;
  readonly items: ReadonlyArray<ViewLinkItem>;
}

const isWebDetails = (details: ExternalReferenceDetails): details is WebReferenceDetails =>
  details.provider === "web";

const linkImageWidths = (sourceWidth: number) =>
  Array.dedupe([
    ...Array.filter(LINK_IMAGE_WIDTHS, (rung) => rung <= sourceWidth),
    Math.min(sourceWidth, LINK_IMAGE_MAX_WIDTH),
  ]);

interface ToWebPreviewOptions {
  readonly context: ViewContext;
  readonly itemId: string;
  readonly page: WebReferenceDetails;
}

const toWebPreview = ({ context, itemId, page }: ToWebPreviewOptions) => {
  const base = viewItemMediaPath({
    connectionId: context.connectionId,
    linkNonce: context.linkNonce,
    kind: "link-image",
    itemId,
    mediaId: page.webPageId,
  });

  return {
    webPageId: page.webPageId,
    title: page.title,
    description: page.description,
    siteName: page.siteName,
    image: pipe(
      Option.fromNullable(page.image),
      Option.map(({ width, height }) => ({
        width,
        height,
        url: base,
        variants: Array.flatMap(linkImageWidths(width), (rung) =>
          Array.map(LINK_IMAGE_FORMATS, (format) => ({
            width: rung,
            format,
            url: viewAssetVariantPath({ base, width: rung, format }),
          })),
        ),
      })),
      Option.getOrNull,
    ),
  } satisfies ConnectViewWebPreview;
};

export const loadViewLinkPreviews = Effect.fn("connect.view.linkPreviews")(function* ({
  context,
  items,
}: ViewLinkResourcesOptions) {
  const db = yield* PrismaService;

  const links = pipe(
    Array.flatMap(items, ({ id, content }) =>
      Array.map(webLinksOf(content), (link) => ({ ...link, itemId: id })),
    ),
    Array.dedupeWith(
      (left, right) => connectViewReferenceKey(left.attrs) === connectViewReferenceKey(right.attrs),
    ),
  );

  if (!Array.isNonEmptyReadonlyArray(links)) return HashMap.empty<string, ConnectViewWebPreview>();

  const rows = yield* db.connectorResource
    .findMany({
      where: {
        organizationId: context.circle.orgId,
        provider: "Web",
        goneAt: null,
        externalRef: { in: Array.dedupe(Array.map(links, ({ externalRef }) => externalRef)) },
      },
      select: VIEW_LINK_RESOURCE_SELECT,
    })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the shared link previews" })),
    );
  const pages = HashMap.fromIterable(
    Array.filterMap(rows, (row) =>
      pipe(
        referenceDetailsOfRecord(row),
        Option.filter(isWebDetails),
        Option.filter(({ crawlStatus }) => crawlStatus === "ready"),
        Option.map((page) => [row.externalRef, page] as const),
      ),
    ),
  );

  return HashMap.fromIterable(
    Array.filterMap(links, ({ attrs, externalRef, itemId }) =>
      Option.map(
        HashMap.get(pages, externalRef),
        (page) =>
          [connectViewReferenceKey(attrs), toWebPreview({ context, itemId, page })] as const,
      ),
    ),
  );
});

export const viewScreenStudioMedia = ({ context, items }: ViewLinkResourcesOptions) =>
  pipe(
    Array.flatMap(items, ({ id, content }) =>
      Array.map(screenStudioShareIdsOf(content), (shareId) => ({ itemId: id, shareId })),
    ),
    Array.dedupeWith((left, right) => left.shareId === right.shareId),
    Array.map(({ itemId, shareId }) => {
      const base = viewItemMediaPath({
        connectionId: context.connectionId,
        linkNonce: context.linkNonce,
        kind: "screen-studio",
        itemId,
        mediaId: shareId,
      });

      return [shareId, { videoUrl: `${base}/video`, posterUrl: `${base}/poster` }] as const;
    }),
    Record.fromEntries,
  ) satisfies ConnectViewResources["screenStudio"];
