import type { LinkFetchError } from "@reintersect/effect/errors";
import type { WebPageRow } from "@reintersect/effect/services";
import type {
  CrawlFailure,
  CrawlResult,
  ReadOutcome,
  ReadPage,
  WebPageUnsupportedError,
} from "#jobs/crawlWebPage/types";
import { linkHostname, webPageFreshness } from "@reintersect/effect/links";
import { WebPages, webPageContentHash } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect, Either, Option } from "effect";
import { captureWebReferenceResolved } from "#jobs/crawlWebPage/analytics";
import { readPageBody } from "#jobs/crawlWebPage/body";
import { resolveFavicon } from "#jobs/crawlWebPage/favicon";
import { storeWebPageImage } from "#jobs/crawlWebPage/image";
import { crawlFailureOf, fetchPageSource } from "#jobs/crawlWebPage/metadata";
import { afterFanOut, CRAWL_WEB_PAGE_JOB_ID, CrawlWebPagePayload } from "#jobs/crawlWebPage/types";
import { createJob } from "#lib/jobs/index";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";
import { refreshWebPageDerivatives } from "#webPages/refreshWebPageDerivatives";

const CRAWL_WEB_PAGE_CONCURRENCY = 4;

const REUSABLE_FRESHNESS: ReadonlyArray<string> = ["fresh", "terminal", "exhausted"];

const fanOutPage = Effect.fn("jobs.crawlWebPage.fanOut")(function* (
  webPageId: string,
  contentChanged: boolean,
) {
  const webPages = yield* WebPages;

  const affected = yield* webPages.fanOut(webPageId);

  yield* Effect.annotateCurrentSpan({ affected: affected.length, contentChanged });
  yield* Effect.forEach(affected, (reference) => afterFanOut({ ...reference, contentChanged }), {
    discard: true,
  });
});

const reusePage = Effect.fn("jobs.crawlWebPage.reuse")(function* (page: WebPageRow) {
  const webPages = yield* WebPages;

  const content = yield* webPages.readContent(page.id);

  yield* fanOutPage(page.id, false);

  return {
    outcome: "reused",
    failure: page.failure,
    contentSource: Option.getOrNull(Option.map(content, ({ source }) => source)),
    hasImage: page.imageKey !== null,
    hasFavicon: page.favicon?.iconKey != null,
  } satisfies CrawlResult;
});

const recordFailed = Effect.fn("jobs.crawlWebPage.recordFailure")(function* (
  page: WebPageRow,
  { failure, upstreamStatus }: CrawlFailure,
) {
  const webPages = yield* WebPages;

  yield* Effect.annotateCurrentSpan({ failure });
  yield* webPages.recordFailure({ id: page.id, failure, upstreamStatus });
  yield* fanOutPage(page.id, false);

  return {
    outcome: "failed",
    failure,
    contentSource: null,
    hasImage: false,
    hasFavicon: false,
  } satisfies CrawlResult;
});

const recordReady = Effect.fn("jobs.crawlWebPage.record")(function* (
  page: WebPageRow,
  { body, source }: ReadPage,
) {
  const webPages = yield* WebPages;
  const scheduler = yield* ImageTransformScheduler;

  const imageUrl = source.kind === "pdf" ? null : source.imageUrl;
  const candidates = source.kind === "html" ? source.iconCandidates : [];
  const stored = yield* storeWebPageImage(page, imageUrl);
  const faviconId = yield* resolveFavicon(source.finalUrl, candidates);
  const content = Option.getOrUndefined(body);
  const contentHash = webPageContentHash({
    title: source.meta.title,
    description: source.meta.description,
    imageKey: stored.image?.key ?? null,
    text: content?.text ?? null,
  });

  const recorded = yield* webPages.recordCrawl({
    id: page.id,
    meta: source.meta,
    image: stored.image,
    faviconId: Option.getOrUndefined(faviconId),
    contentHash,
    content,
  });

  if (stored.transform !== null) {
    yield* scheduler.scheduleTransform(stored.transform, stored.image?.key ?? undefined);
  }

  const contentChanged = page.contentHash !== contentHash;

  yield* fanOutPage(page.id, contentChanged);
  yield* refreshWebPageDerivatives(page.id).pipe(
    logAndIgnoreFailure({
      label: "Could not derive the sections of a crawled page",
      context: { webPageId: page.id },
    }),
    Effect.when(() => contentChanged),
  );

  return {
    outcome: "ready",
    failure: null,
    contentSource: content?.source ?? null,
    hasImage: recorded.imageKey !== null,
    hasFavicon: recorded.favicon?.iconKey != null,
  } satisfies CrawlResult;
});

const failedWith = (error: LinkFetchError | WebPageUnsupportedError) =>
  Effect.succeed<ReadOutcome>(Either.left(crawlFailureOf(error)));

const crawlPage = Effect.fn("jobs.crawlWebPage.crawl")(function* (page: WebPageRow) {
  const read = yield* fetchPageSource(page.url).pipe(
    Effect.flatMap((source) =>
      Effect.map(readPageBody(source), (body): ReadOutcome => Either.right({ body, source })),
    ),
    Effect.catchTags({
      LinkBlockedError: failedWith,
      LinkInvalidUrlError: failedWith,
      LinkTimeoutError: failedWith,
      LinkTooLargeError: failedWith,
      LinkUnreachableError: failedWith,
      LinkUpstreamStatusError: failedWith,
      WebPageUnsupportedError: failedWith,
    }),
  );

  return yield* Either.match(read, {
    onLeft: (failure) => recordFailed(page, failure),
    onRight: (readPage) => recordReady(page, readPage),
  });
});

export const CrawlWebPage = createJob({
  id: CRAWL_WEB_PAGE_JOB_ID,
  payload: CrawlWebPagePayload,
  concurrency: CRAWL_WEB_PAGE_CONCURRENCY,
  run: Effect.fn("jobs.crawlWebPage")(function* (payload) {
    const webPages = yield* WebPages;

    const startedAt = yield* Clock.currentTimeMillis;
    const stored = yield* webPages.read(payload.normalizedUrl);
    const page = yield* Option.match(stored, {
      onNone: () =>
        webPages.seed({ normalizedUrl: payload.normalizedUrl, url: payload.normalizedUrl }),
      onSome: Effect.succeed,
    });
    const freshness = webPageFreshness(page, new Date(startedAt));
    const reuse = REUSABLE_FRESHNESS.includes(freshness) && payload.force !== true;

    yield* Effect.annotateCurrentSpan({
      freshness,
      host: linkHostname(page.normalizedUrl),
      trigger: payload.trigger,
    });

    const result = yield* Effect.if(reuse, {
      onTrue: () => reusePage(page),
      onFalse: () => crawlPage(page),
    });
    const finishedAt = yield* Clock.currentTimeMillis;

    yield* Effect.annotateCurrentSpan({ outcome: result.outcome });
    yield* captureWebReferenceResolved({ ...result, payload, durationMs: finishedAt - startedAt });
  }),
  onFinalFailure: Effect.fn("jobs.crawlWebPage.onFinalFailure")(function* (payload, cause) {
    const webPages = yield* WebPages;

    yield* Effect.logWarning("Web page crawl gave up", { url: payload.normalizedUrl, cause });

    const stored = yield* webPages.read(payload.normalizedUrl);

    yield* Option.match(stored, {
      onNone: () => Effect.void,
      onSome: (page) =>
        Effect.gen(function* () {
          if (page.status === "Ready") return;

          yield* webPages.recordFailure({ id: page.id, failure: "unreachable" });
          yield* fanOutPage(page.id, false);
        }),
    });
  }),
});
