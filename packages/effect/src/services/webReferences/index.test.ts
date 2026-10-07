import type { WebPageRow } from "#services/webPages/index";
import type { ScheduleWebPageCrawlOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaUniqueConstraintError } from "@reintersect/database";
import { Deferred, Effect, Exit, Layer, Option, Ref, TestClock } from "effect";
import { ExternalReferenceNotFound } from "#schema/externalReferences/index";
import { WebPages } from "#services/webPages/index";
import { WebReferences, webReferenceStartsCrawl } from "./index";
import { WebPageCrawlScheduler } from "./scheduler";

const NOW = new Date("2026-09-25T12:00:00.000Z");

const TARGET = {
  provider: "web",
  kind: "page",
  identifier: "https://example.com/a",
  url: "https://example.com/a?utm_source=x",
} as const;

const REQUESTER = { memberId: "member_1", orgId: "org_1", userId: "user_1" };

const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

const PAGE: WebPageRow = {
  id: "web_page_1",
  normalizedUrl: TARGET.identifier,
  url: TARGET.url,
  finalUrl: null,
  canonicalUrl: null,
  status: "Pending",
  failure: null,
  upstreamStatus: null,
  title: null,
  description: null,
  siteName: null,
  ogType: null,
  publishedAt: null,
  modifiedAt: null,
  author: null,
  lang: null,
  contentType: null,
  seedTitle: null,
  seedPublishedAt: null,
  imageSourceUrl: null,
  imageKey: null,
  imageWidth: null,
  imageHeight: null,
  imageTransformedAt: null,
  faviconId: null,
  contentHash: null,
  version: 0,
  attempts: 0,
  fetchedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
  favicon: null,
};

interface Recorded {
  readonly crawls: ScheduleWebPageCrawlOptions[];
  readonly seeds: unknown[];
}

const fixture = (stored: WebPageRow | null, recorded: Recorded) =>
  Layer.mergeAll(
    Layer.succeed(
      WebPages,
      WebPages.make({
        read: () => Effect.succeed(Option.fromNullable(stored)),
        seed: (options) => {
          recorded.seeds.push(options);

          return Effect.succeed(PAGE);
        },
        recordCrawl: () => Effect.die("Unexpected crawl write"),
        recordFailure: () => Effect.die("Unexpected failure write"),
        readContent: () => Effect.die("Unexpected body read"),
        fanOut: () => Effect.die("Unexpected fan out"),
      }),
    ),
    Layer.succeed(WebPageCrawlScheduler, {
      scheduleCrawl: (options) => Effect.sync(() => recorded.crawls.push(options)),
    }),
  );

const resolveWith = (stored: WebPageRow | null) =>
  Effect.gen(function* () {
    const recorded: Recorded = { crawls: [], seeds: [] };

    yield* TestClock.setTime(NOW.getTime());

    const exit = yield* Effect.flatMap(WebReferences, (references) =>
      references.resolve({
        orgId: "org_1",
        target: TARGET,
        trigger: "hover",
        requestedBy: REQUESTER,
      }),
    ).pipe(
      Effect.provide(WebReferences.Default.pipe(Layer.provide(fixture(stored, recorded)))),
      Effect.exit,
    );

    return { exit, ...recorded };
  });

const CRAWL = { normalizedUrl: TARGET.identifier, trigger: "hover", requestedBy: REQUESTER };

const detailsOf = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.match(exit, { onFailure: () => null, onSuccess: (details) => details });

describe("WebReferences.resolve", () => {
  it.effect("seeds a missing page and asks for a crawl", () =>
    Effect.gen(function* () {
      const { crawls, exit, seeds } = yield* resolveWith(null);

      expect(seeds).toStrictEqual([{ normalizedUrl: TARGET.identifier, url: TARGET.url }]);
      expect(detailsOf(exit)).toMatchObject({ crawlStatus: "pending", webPageId: "web_page_1" });
      expect(crawls).toStrictEqual([CRAWL]);
    }),
  );

  it.effect("asks again for a page still pending", () =>
    Effect.gen(function* () {
      const { crawls, exit, seeds } = yield* resolveWith({ ...PAGE, seedTitle: "Pasted" });

      expect(seeds).toStrictEqual([]);
      expect(detailsOf(exit)).toMatchObject({ crawlStatus: "pending", title: "Pasted" });
      expect(crawls).toStrictEqual([CRAWL]);
    }),
  );

  it.effect("reuses a fresh ready page without a crawl", () =>
    Effect.gen(function* () {
      const { crawls, exit } = yield* resolveWith({
        ...PAGE,
        status: "Ready",
        title: "A page",
        fetchedAt: hoursAgo(24),
      });

      expect(detailsOf(exit)).toMatchObject({ crawlStatus: "ready", title: "A page" });
      expect(crawls).toStrictEqual([]);
    }),
  );

  it.effect("serves a stale ready page and refreshes it", () =>
    Effect.gen(function* () {
      const { crawls, exit } = yield* resolveWith({
        ...PAGE,
        status: "Ready",
        title: "A page",
        fetchedAt: hoursAgo(24 * 8),
      });

      expect(detailsOf(exit)).toMatchObject({ crawlStatus: "ready" });
      expect(crawls).toStrictEqual([CRAWL]);
    }),
  );

  it.effect.each(["blocked", "invalid"] as const)("never retries a %s page", (failure) =>
    Effect.gen(function* () {
      const { crawls, exit } = yield* resolveWith({
        ...PAGE,
        status: "Failed",
        failure,
        attempts: 1,
        fetchedAt: hoursAgo(48),
      });

      expect(detailsOf(exit)).toMatchObject({ crawlStatus: "failed", failure });
      expect(crawls).toStrictEqual([]);
    }),
  );

  it.effect("answers a page missing twice as not found", () =>
    Effect.gen(function* () {
      const { crawls, exit } = yield* resolveWith({
        ...PAGE,
        status: "Failed",
        failure: "not_found",
        attempts: 2,
        fetchedAt: hoursAgo(0.5),
      });

      expect(exit).toStrictEqual(
        Exit.fail(new ExternalReferenceNotFound({ message: "This page is no longer available" })),
      );
      expect(crawls).toStrictEqual([]);
    }),
  );

  it.effect("keeps a page missing once as failed until a second crawl confirms it", () =>
    Effect.gen(function* () {
      const { crawls, exit } = yield* resolveWith({
        ...PAGE,
        status: "Failed",
        failure: "not_found",
        attempts: 1,
        fetchedAt: hoursAgo(0.5),
      });

      expect(detailsOf(exit)).toMatchObject({ crawlStatus: "failed", failure: "not_found" });
      expect(crawls).toStrictEqual([]);
    }),
  );

  it.effect("rechecks a page missing once after the retry window", () =>
    Effect.gen(function* () {
      const { crawls, exit } = yield* resolveWith({
        ...PAGE,
        status: "Failed",
        failure: "not_found",
        attempts: 1,
        fetchedAt: hoursAgo(2),
      });

      expect(detailsOf(exit)).toMatchObject({ crawlStatus: "failed", failure: "not_found" });
      expect(crawls).toStrictEqual([CRAWL]);
    }),
  );

  it.effect("retries a transient failure after an hour", () =>
    Effect.gen(function* () {
      const { crawls, exit } = yield* resolveWith({
        ...PAGE,
        status: "Failed",
        failure: "timeout",
        attempts: 1,
        fetchedAt: hoursAgo(2),
      });

      expect(detailsOf(exit)).toMatchObject({ crawlStatus: "failed", failure: "timeout" });
      expect(crawls).toStrictEqual([CRAWL]);
    }),
  );

  it.effect("holds a transient failure inside the retry window", () =>
    Effect.gen(function* () {
      const { crawls, exit } = yield* resolveWith({
        ...PAGE,
        status: "Failed",
        failure: "timeout",
        attempts: 1,
        fetchedAt: hoursAgo(0.5),
      });

      expect(detailsOf(exit)).toMatchObject({ crawlStatus: "failed" });
      expect(crawls).toStrictEqual([]);
    }),
  );

  it.effect("stops once the attempts run out", () =>
    Effect.gen(function* () {
      const { crawls, exit } = yield* resolveWith({
        ...PAGE,
        status: "Failed",
        failure: "unreachable",
        attempts: 4,
        fetchedAt: hoursAgo(48),
      });

      expect(detailsOf(exit)).toMatchObject({ crawlStatus: "failed", webPageId: "web_page_1" });
      expect(crawls).toStrictEqual([]);
    }),
  );
});

const DUPLICATE_SAVE = new PrismaUniqueConstraintError({
  cause: new Error("P2002") as never,
  operation: "upsert",
  model: "WebPage",
});

const racingFirstViews = (recorded: Recorded) =>
  Effect.gen(function* () {
    const saved = yield* Ref.make(Option.none<WebPageRow>());
    const reads = yield* Ref.make(0);
    const bothRead = yield* Deferred.make<void>();

    const pages = Layer.mergeAll(
      Layer.succeed(
        WebPages,
        WebPages.make({
          read: () =>
            Ref.get(saved).pipe(
              Effect.tap(() =>
                Ref.updateAndGet(reads, (count) => count + 1).pipe(
                  Effect.flatMap((count) =>
                    Deferred.succeed(bothRead, undefined).pipe(Effect.when(() => count === 2)),
                  ),
                  Effect.zipRight(Deferred.await(bothRead)),
                ),
              ),
            ),
          seed: (options) =>
            Effect.sync(() => recorded.seeds.push(options)).pipe(
              Effect.zipRight(Ref.getAndSet(saved, Option.some(PAGE))),
              Effect.flatMap(
                Option.match({
                  onNone: () => Effect.succeed(PAGE),
                  onSome: () => Effect.fail(DUPLICATE_SAVE),
                }),
              ),
            ),
          recordCrawl: () => Effect.die("Unexpected crawl write"),
          recordFailure: () => Effect.die("Unexpected failure write"),
          readContent: () => Effect.die("Unexpected body read"),
          fanOut: () => Effect.die("Unexpected fan out"),
        }),
      ),
      Layer.succeed(WebPageCrawlScheduler, {
        scheduleCrawl: (options) => Effect.sync(() => recorded.crawls.push(options)),
      }),
    );

    return { pages, reads };
  });

describe("WebReferences.resolve for concurrent first views", () => {
  it.effect("hands the view that loses the save the row the other view saved", () =>
    Effect.gen(function* () {
      const recorded: Recorded = { crawls: [], seeds: [] };
      const { pages, reads } = yield* racingFirstViews(recorded);
      const view = Effect.flatMap(WebReferences, (references) =>
        references.resolve({
          orgId: "org_1",
          target: TARGET,
          trigger: "hover",
          requestedBy: REQUESTER,
        }),
      );

      yield* TestClock.setTime(NOW.getTime());

      const views = yield* Effect.all([view, view], { concurrency: 2 }).pipe(
        Effect.provide(WebReferences.Default.pipe(Layer.provide(pages))),
      );

      expect(views.map(({ webPageId }) => webPageId)).toStrictEqual(["web_page_1", "web_page_1"]);
      expect(recorded.seeds).toHaveLength(2);
      expect(yield* Ref.get(reads)).toBe(3);
    }),
  );
});

interface StartsCrawlCase {
  readonly name: string;
  readonly stored: WebPageRow | null;
  readonly starts: boolean;
}

const STARTS_CRAWL_CASES: ReadonlyArray<StartsCrawlCase> = [
  { name: "a page it has never seen", stored: null, starts: true },
  { name: "a page whose first crawl is still pending", stored: PAGE, starts: false },
  {
    name: "a ready page inside the week",
    stored: { ...PAGE, status: "Ready", fetchedAt: hoursAgo(24) },
    starts: false,
  },
  {
    name: "a ready page older than a week",
    stored: { ...PAGE, status: "Ready", fetchedAt: hoursAgo(24 * 8) },
    starts: true,
  },
  {
    name: "a transient failure past its retry window",
    stored: { ...PAGE, status: "Failed", failure: "timeout", attempts: 1, fetchedAt: hoursAgo(2) },
    starts: true,
  },
  {
    name: "a blocked page",
    stored: { ...PAGE, status: "Failed", failure: "blocked", attempts: 1, fetchedAt: hoursAgo(48) },
    starts: false,
  },
];

describe("webReferenceStartsCrawl", () => {
  it.effect.each(STARTS_CRAWL_CASES)("answers $starts for $name", ({ starts, stored }) =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());

      const answer = yield* webReferenceStartsCrawl(TARGET.identifier).pipe(
        Effect.provide(fixture(stored, { crawls: [], seeds: [] })),
      );

      expect(answer).toBe(starts);
    }),
  );
});
