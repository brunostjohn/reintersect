import type { WebReferenceDetails } from "#schema/externalReferences/web";
import type { WebFaviconRow, WebPageContentHashOptions, WebPageRow } from "./types";
import { createHash } from "node:crypto";
import { Match, Option } from "effect";
import { linkHostname } from "#links/index";

const isoOrNull = (value: Date | null) => (value === null ? null : value.toISOString());

const crawlStatusOf = (status: WebPageRow["status"]) =>
  Match.value(status).pipe(
    Match.when("Pending", () => "pending" as const),
    Match.when("Ready", () => "ready" as const),
    Match.when("Failed", () => "failed" as const),
    Match.exhaustive,
  );

const imageOf = ({ imageHeight, imageKey, imageWidth }: WebPageRow) =>
  imageKey !== null &&
  imageWidth !== null &&
  imageHeight !== null &&
  imageWidth > 0 &&
  imageHeight > 0
    ? { key: imageKey, width: imageWidth, height: imageHeight }
    : null;

const faviconOf = (favicon: WebFaviconRow | null) =>
  Option.getOrNull(
    Option.flatMap(Option.fromNullable(favicon), ({ iconKey, id }) =>
      Option.map(Option.fromNullable(iconKey), (key) => ({ id, key })),
    ),
  );

export const webReferenceDetailsOfPage = (
  page: WebPageRow,
  favicon: WebFaviconRow | null,
): WebReferenceDetails => ({
  provider: "web",
  kind: "page",
  identifier: page.normalizedUrl,
  url: page.normalizedUrl,
  title: page.title ?? page.seedTitle ?? "",
  description: page.description,
  webPageId: page.id,
  host: linkHostname(page.normalizedUrl),
  siteName: page.siteName,
  ogType: page.ogType,
  publishedAt: isoOrNull(page.publishedAt ?? page.seedPublishedAt),
  author: page.author,
  lang: page.lang,
  contentType: page.contentType,
  canonicalUrl: page.canonicalUrl,
  finalUrl: page.finalUrl,
  image: imageOf(page),
  favicon: faviconOf(favicon),
  crawlStatus: crawlStatusOf(page.status),
  failure: page.failure,
  fetchedAt: isoOrNull(page.fetchedAt),
});

export const webPageContentHash = ({
  description,
  imageKey,
  text,
  title,
}: WebPageContentHashOptions) =>
  createHash("sha256")
    .update(JSON.stringify([title, description, imageKey, text]))
    .digest("hex");
