import { Array, Config, Duration, Effect, Option, Redacted, Schema } from "effect";
import { Firecrawl as FirecrawlClient, type ScrapeOptions } from "firecrawl";
import {
  FirecrawlCreateCause,
  FirecrawlDecodeCause,
  FirecrawlError,
  FirecrawlNotConfiguredCause,
  FirecrawlScrapeCause,
} from "#errors/firecrawl";
import { linkHostname } from "#links/normalize";
import { collapseWebText } from "#services/webContent/readability";

export const FIRECRAWL_SCRAPE_TIMEOUT = Duration.seconds(45);

const FIRECRAWL_SCRAPE_OPTIONS: ScrapeOptions = {
  formats: ["markdown"],
  onlyMainContent: true,
  timeout: 30_000,
};

const SCRAPE_MESSAGE = "Failed to scrape the page with Firecrawl";
const DECODE_MESSAGE = "Firecrawl answered with an unusable document";
const NOT_CONFIGURED_MESSAGE = "Firecrawl is not configured";
const CREATE_MESSAGE = "Failed to create the Firecrawl client";
const TIMEOUT_MESSAGE = "Firecrawl did not answer in time";

export interface FirecrawlScrape {
  readonly markdown: string;
  readonly title?: string;
  readonly description?: string;
  readonly ogImage?: string;
  readonly sourceUrl?: string;
  readonly statusCode?: number;
}

export interface FirecrawlOperations {
  readonly scrapeMarkdown: (url: string) => Effect.Effect<FirecrawlScrape, FirecrawlError>;
}

export interface FirecrawlScrapeClient {
  readonly scrape: (url: string, options: ScrapeOptions) => Promise<unknown>;
}

const FirecrawlDocumentSchema = Schema.Struct({
  markdown: Schema.String,
  metadata: Schema.optional(
    Schema.Struct({
      title: Schema.optional(Schema.String),
      description: Schema.optional(Schema.String),
      ogImage: Schema.optional(Schema.String),
      url: Schema.optional(Schema.String),
      statusCode: Schema.optional(Schema.Number),
    }),
  ),
});

const SdkStatusSchema = Schema.Struct({ status: Schema.Number });

const MARKDOWN_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^\s*(`{3,}|~{3,}).*$/gm, ""],
  [/!\[[^\]]*\]\([^)]*\)/g, ""],
  [/!\[[^\]]*\]\[[^\]]*\]/g, ""],
  [/\[([^\]]*)\]\([^)]*\)/g, "$1"],
  [/\[([^\]]*)\]\[[^\]]*\]/g, "$1"],
  [/^\s{0,3}\[[^\]]+\]:\s+\S+.*$/gm, ""],
  [/<(https?:\/\/[^>\s]+)>/g, "$1"],
  [/^\s{0,3}#{1,6}\s+/gm, ""],
  [/\s+#+\s*$/gm, ""],
  [/^\s{0,3}>\s?/gm, ""],
  [/^\s*(?:[-*+]|\d+[.)])\s+/gm, ""],
  [/(\*\*|__)(\S(?:.*?\S)?)\1/g, "$2"],
  [/(?<![\w*])\*(\S(?:.*?\S)?)\*(?![\w*])/g, "$1"],
  [/(?<![\w_])_(\S(?:.*?\S)?)_(?![\w_])/g, "$1"],
  [/~~(\S(?:.*?\S)?)~~/g, "$1"],
  [/`([^`]+)`/g, "$1"],
];

export const markdownToText = (markdown: string) =>
  collapseWebText(
    Array.reduce(MARKDOWN_REPLACEMENTS, markdown, (text, [pattern, replacement]) =>
      text.replace(pattern, replacement),
    ),
  );

const isRetryableStatus = (status: number) => status === 429 || status >= 500;

const scrapeFailure = (originalError: unknown) => {
  const status = Schema.decodeUnknownOption(SdkStatusSchema)(originalError).pipe(
    Option.map(({ status: value }) => value),
  );

  return new FirecrawlError({
    message: SCRAPE_MESSAGE,
    cause: new FirecrawlScrapeCause({ originalError, status: Option.getOrUndefined(status) }),
    retryable: Option.match(status, { onNone: () => false, onSome: isRetryableStatus }),
  });
};

export const makeFirecrawl = (client: FirecrawlScrapeClient): FirecrawlOperations => ({
  scrapeMarkdown: Effect.fn("firecrawl.scrape")(
    function* (url: string) {
      yield* Effect.annotateCurrentSpan({
        host: linkHostname(url),
      });

      const document = yield* Effect.tryPromise({
        try: () => client.scrape(url, FIRECRAWL_SCRAPE_OPTIONS),
        catch: scrapeFailure,
      });

      const { markdown, metadata } = yield* Schema.decodeUnknown(FirecrawlDocumentSchema)(
        document,
      ).pipe(
        Effect.catchTag("ParseError", (originalError) =>
          Effect.fail(
            new FirecrawlError({
              message: DECODE_MESSAGE,
              cause: new FirecrawlDecodeCause({ originalError }),
              retryable: false,
            }),
          ),
        ),
      );

      return {
        markdown,
        title: metadata?.title,
        description: metadata?.description,
        ogImage: metadata?.ogImage,
        sourceUrl: metadata?.url,
        statusCode: metadata?.statusCode,
      } satisfies FirecrawlScrape;
    },
    (effect) =>
      Effect.timeoutFail(effect, {
        duration: FIRECRAWL_SCRAPE_TIMEOUT,
        onTimeout: () =>
          new FirecrawlError({
            message: TIMEOUT_MESSAGE,
            cause: new FirecrawlScrapeCause({ originalError: TIMEOUT_MESSAGE }),
            retryable: true,
          }),
      }),
  ),
});

const notConfiguredFirecrawl: FirecrawlOperations = {
  scrapeMarkdown: () =>
    Effect.fail(
      new FirecrawlError({
        message: NOT_CONFIGURED_MESSAGE,
        cause: new FirecrawlNotConfiguredCause(),
        retryable: false,
      }),
    ),
};

export class Firecrawl extends Effect.Service<Firecrawl>()(
  "@reintersect/effect/services/Firecrawl",
  {
    effect: Effect.gen(function* () {
      const apiKey = yield* Config.option(Config.redacted("FIRECRAWL_API_KEY"));

      return yield* Option.match(apiKey, {
        onNone: () => Effect.succeed(notConfiguredFirecrawl),
        onSome: (key) =>
          Effect.try({
            try: () => new FirecrawlClient({ apiKey: Redacted.value(key) }),
            catch: (originalError) =>
              new FirecrawlError({
                message: CREATE_MESSAGE,
                cause: new FirecrawlCreateCause({ originalError }),
                retryable: false,
              }),
          }).pipe(Effect.map(makeFirecrawl)),
      });
    }),
  },
) {}
