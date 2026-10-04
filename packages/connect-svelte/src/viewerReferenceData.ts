import type { ImageVariantFormat } from "@reintersect/effect/imageVariants";
import type { WebReferenceDetails } from "@reintersect/effect/schema/externalReferences";
import type {
  ConnectorResourceLookup,
  ConnectorResourceRow,
  ScreenStudioMediaOptions,
} from "@reintersect/tiptap-svelte/adapters";
import type { ViewReference, ViewResources, ViewWebPreview } from "./types";
import { linkHostname } from "@reintersect/effect/links";
import { snapshotOfReferenceDetails } from "@reintersect/effect/schema/connectorResourceProjection";
import { Match, Option, pipe, Record, String } from "effect";
import { resolveBackendUrl } from "./backendUrl";
import { assetVariantUrl } from "./viewerNodeData";

const CRAWLED_PREVIEW_SYNCED_AT = 0;

export interface ViewerWebPage {
  readonly externalRef: string;
  readonly identifier: string;
  readonly host: string;
  readonly reference: ViewReference;
  readonly preview: ViewWebPreview;
}

export const webPageOf = (resources: ViewResources, lookup: ConnectorResourceLookup | undefined) =>
  pipe(
    Option.fromNullable(lookup),
    Option.filter(({ provider }) => provider === "Web"),
    Option.flatMap(({ externalRef }) =>
      pipe(
        Record.get(resources.references, externalRef),
        Option.flatMap((reference) =>
          Option.all({
            identifier: Option.fromNullable(reference.identifier),
            host: Option.liftPredicate(linkHostname(reference.url), String.isNonEmpty),
            preview: Option.fromNullable(reference.preview),
          }).pipe(Option.map((found): ViewerWebPage => ({ ...found, externalRef, reference }))),
        ),
      ),
    ),
    Option.getOrUndefined,
  );

const webPageDetails = ({ identifier, host, reference, preview }: ViewerWebPage) =>
  ({
    provider: "web",
    kind: "page",
    identifier,
    url: reference.url,
    title: preview.title,
    description: preview.description,
    webPageId: preview.webPageId,
    host,
    siteName: preview.siteName,
    ogType: null,
    publishedAt: null,
    author: null,
    lang: null,
    contentType: null,
    canonicalUrl: null,
    finalUrl: null,
    image: Option.getOrNull(
      Option.map(Option.fromNullable(preview.image), ({ url, width, height }) => ({
        key: url,
        width,
        height,
      })),
    ),
    favicon: null,
    crawlStatus: "ready",
    failure: null,
    fetchedAt: null,
  }) satisfies WebReferenceDetails;

export const webPageRow = (page: ViewerWebPage) =>
  ({
    ...snapshotOfReferenceDetails(webPageDetails(page)),
    provider: "Web",
    externalRef: page.externalRef,
    externalCreatedAt: null,
    externalUpdatedAt: null,
    syncedAt: CRAWLED_PREVIEW_SYNCED_AT,
    goneAt: null,
  }) satisfies ConnectorResourceRow;

export interface ViewerLinkImageOptions {
  readonly backendUrl: string;
  readonly imageKey: string;
  readonly width: number;
  readonly format: ImageVariantFormat;
}

export const linkImageUrl = ({ backendUrl, imageKey, width, format }: ViewerLinkImageOptions) =>
  resolveBackendUrl(backendUrl, assetVariantUrl({ url: imageKey, width, format }));

export interface ScreenStudioUrlOptions extends ScreenStudioMediaOptions {
  readonly resources: ViewResources;
  readonly backendUrl: string;
}

export const screenStudioUrl = ({ resources, backendUrl, id, media }: ScreenStudioUrlOptions) =>
  pipe(
    Record.get(resources.screenStudio, id),
    Option.map(({ videoUrl, posterUrl }) =>
      Match.value(media).pipe(
        Match.when("video", () => videoUrl),
        Match.when("poster", () => posterUrl),
        Match.exhaustive,
      ),
    ),
    Option.map((path) => resolveBackendUrl(backendUrl, path)),
    Option.getOrUndefined,
  );
