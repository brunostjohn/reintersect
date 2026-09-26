import type { LinkFetchError, LinkUpstreamStatusError } from "@reintersect/effect/errors";
import type { LinkHtmlMeta, LinkPage, WebPageCrawlMeta } from "@reintersect/effect/services";
import type {
  CrawlFailure,
  FirecrawlPageSource,
  HtmlPageSource,
  PageSource,
  PdfPageSource,
} from "./types";
import { LINK_URL_MAX_LENGTH, linkHostname } from "@reintersect/effect/links";
import {
  type FirecrawlScrape,
  LINK_META_AUTHOR_MAX_LENGTH,
  LINK_META_DESCRIPTION_MAX_LENGTH,
  LINK_META_LANG_MAX_LENGTH,
  LINK_META_OG_TYPE_MAX_LENGTH,
  LINK_META_SITE_NAME_MAX_LENGTH,
  LINK_META_TITLE_MAX_LENGTH,
  LinkFetcher,
  parseHtmlMeta,
} from "@reintersect/effect/services";
import { Array, Effect, Match, Option, pipe } from "effect";
import { scrapeWithFirecrawl } from "./body";
import { WebPageUnsupportedError } from "./types";

const CONTENT_TYPE_MAX_LENGTH = 256;

const FIRECRAWL_FALLBACK_STATUSES: ReadonlyArray<number> = [401, 403, 429, 503];

const NOT_FOUND_STATUSES: ReadonlyArray<number> = [404, 410];

const UNSUPPORTED_MESSAGE = "The page is not a document the crawler reads";

export const boundedText = (value: string | null | undefined, limit: number) =>
  pipe(
    Option.fromNullable(value),
    Option.map((text) => text.trim().slice(0, limit).trim()),
    Option.filter((text) => text.length > 0),
    Option.getOrNull,
  );

const boundedUrl = (value: string | null | undefined) =>
  pipe(
    Option.fromNullable(value),
    Option.filter((url) => url.length > 0 && url.length <= LINK_URL_MAX_LENGTH),
    Option.getOrNull,
  );

const dateOrNull = (value: string | null | undefined) =>
  pipe(
    Option.fromNullable(value),
    Option.map((text) => new Date(text)),
    Option.filter((date) => !Number.isNaN(date.getTime())),
    Option.getOrNull,
  );

export interface CrawlMetaInput extends Partial<Omit<LinkHtmlMeta, "iconCandidates">> {
  readonly finalUrl: string;
  readonly contentType: string;
}

export const crawlMetaOf = (input: CrawlMetaInput): WebPageCrawlMeta => ({
  finalUrl: boundedUrl(input.finalUrl),
  canonicalUrl: boundedUrl(input.canonicalUrl),
  title: boundedText(input.title, LINK_META_TITLE_MAX_LENGTH),
  description: boundedText(input.description, LINK_META_DESCRIPTION_MAX_LENGTH),
  siteName: boundedText(input.siteName, LINK_META_SITE_NAME_MAX_LENGTH),
  ogType: boundedText(input.ogType, LINK_META_OG_TYPE_MAX_LENGTH),
  publishedAt: dateOrNull(input.publishedAt),
  modifiedAt: dateOrNull(input.modifiedAt),
  author: boundedText(input.author, LINK_META_AUTHOR_MAX_LENGTH),
  lang: boundedText(input.lang, LINK_META_LANG_MAX_LENGTH),
  contentType: boundedText(input.contentType, CONTENT_TYPE_MAX_LENGTH),
});

const decodedSegment = (segment: string) =>
  Option.liftThrowable(decodeURIComponent)(segment).pipe(Option.getOrElse(() => segment));

export const pdfTitleOf = (finalUrl: string) =>
  pipe(
    Option.liftThrowable((url: string) => new URL(url))(finalUrl),
    Option.flatMap(({ pathname }) => Array.last(pathname.split("/"))),
    Option.map(decodedSegment),
    Option.getOrUndefined,
  );

const httpsUrlOrNull = (value: string | null | undefined) =>
  pipe(
    Option.fromNullable(value),
    Option.flatMap(Option.liftThrowable((url: string) => new URL(url))),
    Option.filter(({ protocol }) => protocol === "https:"),
    Option.map((url) => url.toString()),
    Option.flatMap((url) => Option.fromNullable(boundedUrl(url))),
    Option.getOrNull,
  );

const htmlSourceOf = (page: LinkPage, html: string): HtmlPageSource => {
  const { iconCandidates, imageUrl, ...meta } = parseHtmlMeta(html, page.finalUrl);

  return {
    kind: "html",
    finalUrl: page.finalUrl,
    contentType: page.contentType,
    html,
    meta: crawlMetaOf({ ...meta, finalUrl: page.finalUrl, contentType: page.contentType }),
    imageUrl: httpsUrlOrNull(imageUrl),
    iconCandidates,
  };
};

const pdfSourceOf = (page: LinkPage, bytes: Uint8Array): PdfPageSource => ({
  kind: "pdf",
  finalUrl: page.finalUrl,
  contentType: page.contentType,
  bytes,
  meta: crawlMetaOf({
    title: pdfTitleOf(page.finalUrl),
    finalUrl: page.finalUrl,
    contentType: page.contentType,
  }),
});

const unsupported = () =>
  Effect.fail(new WebPageUnsupportedError({ message: UNSUPPORTED_MESSAGE }));

const pageSourceOf = (page: LinkPage) =>
  Match.value(page).pipe(
    Match.when({ kind: "html", html: Match.string }, ({ html }) =>
      Effect.succeed<PageSource>(htmlSourceOf(page, html)),
    ),
    Match.when({ kind: "pdf", bytes: Match.instanceOf(Uint8Array) }, ({ bytes }) =>
      Effect.succeed<PageSource>(pdfSourceOf(page, bytes)),
    ),
    Match.orElse(unsupported),
  );

const firecrawlSourceOf = (url: string, scrape: FirecrawlScrape): FirecrawlPageSource => {
  const finalUrl = scrape.sourceUrl ?? url;

  return {
    kind: "firecrawl",
    finalUrl,
    contentType: "text/html",
    scrape,
    meta: crawlMetaOf({
      title: scrape.title,
      description: scrape.description,
      finalUrl,
      contentType: "text/html",
    }),
    imageUrl: httpsUrlOrNull(scrape.ogImage),
  };
};

const firecrawlFallback = (url: string) => (error: LinkUpstreamStatusError) =>
  FIRECRAWL_FALLBACK_STATUSES.includes(error.status)
    ? scrapeWithFirecrawl(url).pipe(
        Effect.flatMap((scraped) =>
          Option.match(scraped, {
            onNone: () => Effect.fail(error),
            onSome: (scrape) => Effect.succeed<PageSource>(firecrawlSourceOf(url, scrape)),
          }),
        ),
      )
    : Effect.fail(error);

export const fetchPageSource = Effect.fn("jobs.crawlWebPage.fetch")(function* (url: string) {
  const fetcher = yield* LinkFetcher;

  yield* Effect.annotateCurrentSpan({ host: linkHostname(url) });

  const source = yield* fetcher
    .fetchPage(url)
    .pipe(
      Effect.flatMap(pageSourceOf),
      Effect.catchTag("LinkUpstreamStatusError", firecrawlFallback(url)),
    );

  yield* Effect.annotateCurrentSpan({ kind: source.kind });

  return source;
});

const failureOf = (failure: CrawlFailure["failure"]) => (): CrawlFailure => ({ failure });

export const crawlFailureOf = (error: LinkFetchError | WebPageUnsupportedError) =>
  Match.value(error).pipe(
    Match.tag("LinkBlockedError", failureOf("blocked")),
    Match.tag("LinkInvalidUrlError", failureOf("invalid")),
    Match.tag("LinkTimeoutError", failureOf("timeout")),
    Match.tag("LinkUnreachableError", failureOf("unreachable")),
    Match.tag("LinkTooLargeError", failureOf("too_large")),
    Match.tag("LinkNotHtmlError", "WebPageUnsupportedError", failureOf("unsupported")),
    Match.tag(
      "LinkUpstreamStatusError",
      ({ status }): CrawlFailure =>
        NOT_FOUND_STATUSES.includes(status)
          ? { failure: "not_found", upstreamStatus: status }
          : { failure: "upstream_status", upstreamStatus: status },
    ),
    Match.exhaustive,
  );
