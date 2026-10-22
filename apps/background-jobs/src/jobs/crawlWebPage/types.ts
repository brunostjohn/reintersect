import type { WebPageFailureValue } from "@reintersect/effect/schema";
import type {
  FirecrawlScrape,
  LinkIconCandidate,
  WebPageContentSource,
  WebPageCrawlImage,
  WebPageCrawlMeta,
} from "@reintersect/effect/services";
import type { TransformTarget } from "#jobs/transformImage/types";
import {
  WebCrawlRequesterSchema,
  WebCrawlTriggerSchema,
} from "@reintersect/effect/services/webReferences/types";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, type Either, type Option, Schema } from "effect";
import { ConnectorScheduling } from "#memory/connectorScheduling";
import { SearchSyncScheduler } from "#services/searchSync";

export const CRAWL_WEB_PAGE_JOB_ID = "crawl-web-page";

export const CrawlWebPagePayload = Schema.Struct({
  normalizedUrl: Schema.String,
  trigger: WebCrawlTriggerSchema,
  requestedBy: Schema.optional(WebCrawlRequesterSchema),
  force: Schema.optional(Schema.Boolean),
});

export type CrawlWebPagePayload = typeof CrawlWebPagePayload.Type;

export class WebPageUnsupportedError extends Schema.TaggedError<WebPageUnsupportedError>()(
  "WebPageUnsupportedError",
  {
    message: Schema.String,
  },
) {}

export type CrawlOutcome = "ready" | "reused" | "failed";

export interface CrawlResult {
  readonly outcome: CrawlOutcome;
  readonly failure: WebPageFailureValue | null;
  readonly contentSource: WebPageContentSource | null;
  readonly hasImage: boolean;
  readonly hasFavicon: boolean;
}

export interface CrawlFailure {
  readonly failure: WebPageFailureValue;
  readonly upstreamStatus?: number;
}

interface PageSourceBase {
  readonly finalUrl: string;
  readonly contentType: string;
}

export interface HtmlPageSource extends PageSourceBase {
  readonly kind: "html";
  readonly html: string;
  readonly meta: WebPageCrawlMeta;
  readonly imageUrl: string | null;
  readonly iconCandidates: ReadonlyArray<LinkIconCandidate>;
}

export interface PdfPageSource extends PageSourceBase {
  readonly kind: "pdf";
  readonly bytes: Uint8Array;
  readonly meta: WebPageCrawlMeta;
}

export interface FirecrawlPageSource extends PageSourceBase {
  readonly kind: "firecrawl";
  readonly scrape: FirecrawlScrape;
  readonly meta: WebPageCrawlMeta;
  readonly imageUrl: string | null;
}

export type PageSource = HtmlPageSource | PdfPageSource | FirecrawlPageSource;

export interface CrawledBody {
  readonly text: string;
  readonly source: WebPageContentSource;
  readonly truncated: boolean;
}

export interface ReadPage {
  readonly source: PageSource;
  readonly body: Option.Option<CrawledBody>;
}

export type ReadOutcome = Either.Either<ReadPage, CrawlFailure>;

export interface StoredWebImage {
  readonly image: WebPageCrawlImage | null;
  readonly transform: TransformTarget | null;
}

export interface AfterFanOutOptions {
  readonly organizationId: string;
  readonly externalRef: string;
  readonly contentChanged: boolean;
}

export const afterFanOut = Effect.fn("jobs.crawlWebPage.afterFanOut")(function* ({
  contentChanged,
  externalRef,
  organizationId,
}: AfterFanOutOptions) {
  const scheduling = yield* ConnectorScheduling;
  const searchSync = yield* SearchSyncScheduler;

  yield* Effect.annotateCurrentSpan({ contentChanged, organizationId });
  yield* searchSync.scheduleLinkSync({ externalRef, organizationId }).pipe(
    logAndIgnoreFailure({
      label: "Could not schedule the link search sync for a crawled page",
      context: { organizationId },
    }),
  );
  yield* scheduling.scheduleReferenceContextRefresh({ externalRef, organizationId }).pipe(
    logAndIgnoreFailure({
      label: "Could not schedule the reference context refresh for a crawled page",
      context: { externalRef, organizationId },
    }),
    Effect.when(() => contentChanged),
  );
});
