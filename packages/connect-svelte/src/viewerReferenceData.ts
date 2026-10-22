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
import { ExternalReferenceDetails } from "@reintersect/effect/schema/externalReferences";
import { Array, Match, Option, pipe, Record, Schema, String } from "effect";
import { resolveBackendUrl } from "./backendUrl";
import { assetVariantUrl } from "./viewerNodeData";

const SNAPSHOT_SYNCED_AT = 0;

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
    syncedAt: SNAPSHOT_SYNCED_AT,
    goneAt: null,
  }) satisfies ConnectorResourceRow;

const timeOf = (date: Date | null) => (date === null ? null : date.getTime());

export const connectorRecordRow = (
  resources: ViewResources,
  lookup: ConnectorResourceLookup | undefined,
) =>
  pipe(
    Option.fromNullable(lookup),
    Option.flatMap(({ provider, externalRef }) =>
      pipe(
        Array.findFirst(Record.values(resources.references), (reference) =>
          Option.filter(
            Option.fromNullable(reference.record),
            (record) => record.externalRef === externalRef,
          ),
        ),
        Option.flatMap(({ details }) =>
          Schema.decodeUnknownOption(ExternalReferenceDetails)(details),
        ),
        Option.map((details) => {
          const snapshot = snapshotOfReferenceDetails(details);

          return {
            ...snapshot,
            provider,
            externalRef,
            externalCreatedAt: timeOf(snapshot.externalCreatedAt),
            externalUpdatedAt: timeOf(snapshot.externalUpdatedAt),
            syncedAt: SNAPSHOT_SYNCED_AT,
            goneAt: null,
          } satisfies ConnectorResourceRow;
        }),
      ),
    ),
    Option.getOrUndefined,
  );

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
