import { normalizeLinkUrl } from "@reintersect/effect/links";
import { ConnectorResourceWebDetailsSchema, webRef } from "@reintersect/effect/schema";
import { classifyReferenceUrl } from "@reintersect/effect/schema/referenceUrls";
import { Array, Option, pipe, Schema } from "effect";

const BOUND_URL_TAGS: ReadonlyArray<string> = ["web", "provider"];

const FAVICON_WIDTH = 64;

const decodeWebDetails = Schema.decodeUnknownOption(ConnectorResourceWebDetailsSchema);

export interface BookmarkFavicon {
  readonly id: string;
  readonly key: string;
}

interface BookmarkResource {
  readonly externalRef: string;
  readonly details: unknown;
}

export const bookmarkWebRef = (href: string) =>
  Option.liftPredicate(href, (value) =>
    BOUND_URL_TAGS.includes(classifyReferenceUrl(value)._tag),
  ).pipe(Option.map((value) => webRef(normalizeLinkUrl(value))));

export const bookmarkWebRefs = (hrefs: ReadonlyArray<string | null>) =>
  pipe(
    hrefs,
    Array.filterMap((href) => Option.flatMap(Option.fromNullable(href), bookmarkWebRef)),
    Array.dedupe,
  );

export const faviconsByRef = (resources: ReadonlyArray<BookmarkResource>) =>
  new Map(
    Array.filterMap(resources, (resource) =>
      decodeWebDetails(resource.details).pipe(
        Option.flatMap(({ favicon }) => Option.fromNullable(favicon)),
        Option.map((favicon): readonly [string, BookmarkFavicon] => [
          resource.externalRef,
          favicon,
        ]),
      ),
    ),
  );

interface FaviconUriOptions {
  readonly apiUrl: string;
  readonly favicon: BookmarkFavicon;
}

export const faviconUri = ({ apiUrl, favicon }: FaviconUriOptions) =>
  `${apiUrl}/link/favicon/${encodeURIComponent(favicon.id)}/${encodeURIComponent(favicon.key)}?w=${FAVICON_WIDTH}&f=webp`;
