import type { FirecrawlError } from "@reintersect/effect/services";
import type { CrawledBody, PageSource } from "./types";
import { linkHostname } from "@reintersect/effect/links";
import {
  capWebText,
  extractMainText,
  Firecrawl,
  markdownToText,
} from "@reintersect/effect/services";
import { Effect, Match, Option } from "effect";
import { extractPdfText } from "#assets/pdfText";
import { withExternalServiceResilience } from "#lib/jobs/index";
import { WebPageUnsupportedError } from "./types";

const UNREADABLE_PDF_MESSAGE = "The PDF has no text the crawler reads";

const isNotConfigured = (error: FirecrawlError) =>
  error.cause._tag === "FirecrawlNotConfiguredCause";

export const scrapeWithFirecrawl = Effect.fn("jobs.crawlWebPage.firecrawl")(function* (
  url: string,
) {
  const firecrawl = yield* Firecrawl;

  const host = linkHostname(url);

  return yield* firecrawl.scrapeMarkdown(url).pipe(
    Effect.map(Option.some),
    Effect.catchIf(isNotConfigured, () => Effect.succeedNone),
    withExternalServiceResilience("Failed to scrape a web page with Firecrawl", { host }),
    Effect.catchTags({
      FirecrawlError: () => Effect.succeedNone,
      TimeoutException: () => Effect.succeedNone,
    }),
  );
});

const bodyOf = (text: string, source: CrawledBody["source"]): Option.Option<CrawledBody> =>
  text.length === 0 ? Option.none() : Option.some({ ...capWebText(text), source });

const readableBody = (html: string, url: string) =>
  extractMainText({ html, url }).pipe(
    Effect.map(
      Option.map(
        ({ text, truncated }): CrawledBody => ({ text, truncated, source: "readability" }),
      ),
    ),
    Effect.catchTag("WebContentExtractError", () => Effect.succeedNone),
  );

const htmlBody = (html: string, url: string) =>
  scrapeWithFirecrawl(url).pipe(
    Effect.flatMap((scraped) =>
      Option.match(scraped, {
        onNone: () => readableBody(html, url),
        onSome: ({ markdown }) => Effect.succeed(bodyOf(markdownToText(markdown), "firecrawl")),
      }),
    ),
  );

const pdfBody = (bytes: Uint8Array) =>
  extractPdfText(bytes).pipe(
    Effect.map(({ text }) => bodyOf(text, "pdf")),
    Effect.catchTag("PdfTextError", () =>
      Effect.fail(new WebPageUnsupportedError({ message: UNREADABLE_PDF_MESSAGE })),
    ),
  );

export const readPageBody = Effect.fn("jobs.crawlWebPage.body")(function* (source: PageSource) {
  const body = yield* Match.value(source).pipe(
    Match.when({ kind: "html" }, ({ finalUrl, html }) => htmlBody(html, finalUrl)),
    Match.when({ kind: "pdf" }, ({ bytes }) => pdfBody(bytes)),
    Match.when({ kind: "firecrawl" }, ({ scrape }) =>
      Effect.succeed(bodyOf(markdownToText(scrape.markdown), "firecrawl")),
    ),
    Match.exhaustive,
  );

  yield* Effect.annotateCurrentSpan({
    host: linkHostname(source.finalUrl),
    source: Option.match(body, { onNone: () => "none", onSome: ({ source: from }) => from }),
  });

  return body;
});
