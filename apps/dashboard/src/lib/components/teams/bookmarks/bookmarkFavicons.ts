import type { BookmarkResource } from "./types";
import { normalizeLinkUrl } from "@reintersect/effect/links";
import { ConnectorResourceWebDetailsSchema, webRef } from "@reintersect/effect/schema";
import { classifyReferenceUrl } from "@reintersect/effect/schema/referenceUrls";
import { Array, Option, pipe, Schema } from "effect";

const BOUND_URL_TAGS: ReadonlyArray<string> = ["web", "provider"];

const decodeWebDetails = Schema.decodeUnknownOption(ConnectorResourceWebDetailsSchema);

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

export const webDetailsOf = (resource: Pick<BookmarkResource, "details">) =>
  decodeWebDetails(resource.details);

export const faviconsByRef = (resources: ReadonlyArray<BookmarkResource>) =>
  new Map(
    Array.filterMap(resources, (resource) =>
      webDetailsOf(resource).pipe(
        Option.flatMap(({ favicon }) => Option.fromNullable(favicon)),
        Option.map((favicon) => [resource.externalRef, favicon] as const),
      ),
    ),
  );
