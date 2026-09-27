import type { WebPageRow } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option, TestClock } from "effect";
import { webReferenceDetailsOfPage } from "./details";
import { WebPages } from "./index";

const NOW = new Date("2026-09-25T12:00:00.000Z");

const FAVICON = {
  id: "favicon_1",
  host: "example.com",
  sourceUrl: "https://www.example.com/favicon.ico",
  iconKey: "web/favicons/favicon_1/def",
  width: 32,
  height: 32,
  transformedAt: null,
  failure: null,
  attempts: 0,
  fetchedAt: NOW,
  createdAt: NOW,
  updatedAt: NOW,
};

const PAGE: WebPageRow = {
  id: "web_page_1",
  normalizedUrl: "https://www.example.com/a",
  url: "https://www.example.com/a?utm_source=x",
  finalUrl: "https://www.example.com/a",
  canonicalUrl: null,
  status: "Ready",
  failure: null,
  upstreamStatus: null,
  title: "A page",
  description: "About a page",
  siteName: "Example",
  ogType: "article",
  publishedAt: new Date("2026-09-20T00:00:00.000Z"),
  modifiedAt: null,
  author: "Mira Chen",
  lang: "en",
  contentType: "text/html",
  seedTitle: null,
  seedPublishedAt: null,
  imageSourceUrl: "https://www.example.com/og.png",
  imageKey: "web/pages/web_page_1/abc",
  imageWidth: 1200,
  imageHeight: 630,
  imageTransformedAt: null,
  faviconId: "favicon_1",
  contentHash: "hash_1",
  version: 2,
  attempts: 0,
  fetchedAt: NOW,
  createdAt: NOW,
  updatedAt: NOW,
  favicon: FAVICON,
};

const META = {
  finalUrl: "https://www.example.com/a",
  canonicalUrl: null,
  title: "A page",
  description: "About a page",
  siteName: "Example",
  ogType: "article",
  publishedAt: null,
  modifiedAt: null,
  author: null,
  lang: "en",
  contentType: "text/html",
};

interface Call {
  readonly method: string;
  readonly args: unknown;
}

const prisma = (calls: Call[], page: WebPageRow | null = PAGE) => {
  const record = (method: string, result: unknown) => (args: unknown) => {
    calls.push({ method, args });

    return Effect.succeed(result);
  };

  return Layer.succeed(PrismaService, {
    $transaction: (effect: unknown) => effect,
    webPage: {
      findUnique: record("webPage.findUnique", page),
      findUniqueOrThrow: record("webPage.findUniqueOrThrow", page),
      upsert: record("webPage.upsert", page),
      update: record("webPage.update", page),
    },
    webPageContent: {
      findUnique: record("webPageContent.findUnique", {
        text: "Body",
        source: "readability",
        version: 2,
        truncated: false,
        summaryShort: "A short page.",
        summaryText: "A longer summary of the page.",
      }),
      upsert: record("webPageContent.upsert", {}),
      deleteMany: record("webPageContent.deleteMany", { count: 1 }),
    },
    connectorResource: {
      updateMany: record("connectorResource.updateMany", { count: 2 }),
      findMany: record("connectorResource.findMany", [
        { organizationId: "org_1", externalRef: "web:https://www.example.com/a" },
        { organizationId: "org_2", externalRef: "web:https://www.example.com/a" },
      ]),
    },
  } as never);
};

const withPages = <A, E>(
  calls: Call[],
  effect: (pages: WebPages) => Effect.Effect<A, E>,
  page?: WebPageRow | null,
) =>
  Effect.flatMap(WebPages, effect).pipe(
    Effect.provide(WebPages.Default.pipe(Layer.provide(prisma(calls, page)))),
  );

const callsTo = (calls: ReadonlyArray<Call>, method: string) =>
  calls.filter((call) => call.method === method).map(({ args }) => args);

describe("WebPages", () => {
  it.effect("seeds a pending row without touching an existing one", () =>
    Effect.gen(function* () {
      const calls: Call[] = [];

      yield* withPages(calls, (pages) =>
        pages.seed({
          normalizedUrl: PAGE.normalizedUrl,
          url: PAGE.normalizedUrl,
          title: "Pasted title",
          publishedAt: NOW,
        }),
      );

      expect(callsTo(calls, "webPage.upsert")).toStrictEqual([
        {
          where: { normalizedUrl: PAGE.normalizedUrl },
          create: {
            normalizedUrl: PAGE.normalizedUrl,
            url: PAGE.normalizedUrl,
            seedTitle: "Pasted title",
            seedPublishedAt: NOW,
          },
          update: {},
          include: { favicon: true },
        },
      ]);
    }),
  );

  it.effect("reads nothing for an unknown address", () =>
    Effect.gen(function* () {
      const read = yield* withPages([], (pages) => pages.read("https://example.com/b"), null);

      expect(Option.isNone(read)).toBe(true);
    }),
  );

  it.effect("keeps the version when a crawl changed nothing", () =>
    Effect.gen(function* () {
      const calls: Call[] = [];

      yield* TestClock.setTime(NOW.getTime());
      yield* withPages(calls, (pages) =>
        pages.recordCrawl({
          id: PAGE.id,
          meta: META,
          contentHash: "hash_1",
          content: { text: "Body", source: "readability", truncated: false },
        }),
      );

      expect(callsTo(calls, "webPage.update")[0]).toMatchObject({
        where: { id: PAGE.id },
        data: {
          ...META,
          contentHash: "hash_1",
          version: 2,
          attempts: 0,
          status: "Ready",
          failure: null,
          fetchedAt: NOW,
        },
      });
      expect(callsTo(calls, "webPageContent.upsert")).toStrictEqual([
        {
          where: { webPageId: PAGE.id },
          create: {
            webPageId: PAGE.id,
            version: 2,
            text: "Body",
            source: "readability",
            truncated: false,
            fetchedAt: NOW,
          },
          update: {
            version: 2,
            text: "Body",
            source: "readability",
            truncated: false,
            fetchedAt: NOW,
          },
        },
      ]);
    }),
  );

  it.effect("bumps the version and clears the body when the page changed and has none", () =>
    Effect.gen(function* () {
      const calls: Call[] = [];

      yield* withPages(calls, (pages) =>
        pages.recordCrawl({
          id: PAGE.id,
          meta: META,
          contentHash: "hash_2",
          image: {
            sourceUrl: "https://www.example.com/og2.png",
            key: null,
            width: null,
            height: null,
          },
          faviconId: null,
        }),
      );

      expect(callsTo(calls, "webPage.update")[0]).toMatchObject({
        data: {
          version: 3,
          contentHash: "hash_2",
          imageSourceUrl: "https://www.example.com/og2.png",
          imageKey: null,
          faviconId: null,
        },
      });
      expect(callsTo(calls, "webPageContent.deleteMany")).toStrictEqual([
        { where: { webPageId: PAGE.id } },
      ]);
    }),
  );

  it.effect("records a failure as one more attempt", () =>
    Effect.gen(function* () {
      const calls: Call[] = [];

      yield* TestClock.setTime(NOW.getTime());
      yield* withPages(calls, (pages) => pages.recordFailure({ id: PAGE.id, failure: "timeout" }));

      expect(callsTo(calls, "webPage.update")[0]).toMatchObject({
        where: { id: PAGE.id },
        data: {
          status: "Failed",
          failure: "timeout",
          upstreamStatus: null,
          fetchedAt: NOW,
          attempts: { increment: 1 },
        },
      });
    }),
  );

  it.effect("reads the stored body", () =>
    Effect.gen(function* () {
      const content = yield* withPages([], (pages) => pages.readContent(PAGE.id));

      expect(content).toStrictEqual(
        Option.some({
          text: "Body",
          source: "readability",
          version: 2,
          truncated: false,
          summaryShort: "A short page.",
          summaryText: "A longer summary of the page.",
        }),
      );
    }),
  );

  it.effect("fans the crawl out to every workspace row in one write", () =>
    Effect.gen(function* () {
      const calls: Call[] = [];

      yield* TestClock.setTime(NOW.getTime());

      const affected = yield* withPages(calls, (pages) => pages.fanOut(PAGE.id));
      const [stamp, write] = callsTo(calls, "connectorResource.updateMany");

      expect(affected).toStrictEqual([
        { organizationId: "org_1", externalRef: "web:https://www.example.com/a" },
        { organizationId: "org_2", externalRef: "web:https://www.example.com/a" },
      ]);
      expect(stamp).toStrictEqual({
        where: { externalRef: "web:https://www.example.com/a", webPageId: null },
        data: { webPageId: PAGE.id },
      });
      expect(write).toMatchObject({
        where: { webPageId: PAGE.id },
        data: {
          url: PAGE.normalizedUrl,
          title: "A page",
          description: "About a page",
          syncedAt: NOW,
          goneAt: null,
          details: {
            _tag: "web",
            webPageId: PAGE.id,
            crawlStatus: "ready",
            image: { key: "web/pages/web_page_1/abc", width: 1200, height: 630 },
            favicon: { id: "favicon_1", key: "web/favicons/favicon_1/def" },
          },
        },
      });
    }),
  );

  it.effect("fans nothing out for a missing page", () =>
    Effect.gen(function* () {
      const calls: Call[] = [];
      const affected = yield* withPages(calls, (pages) => pages.fanOut("web_page_9"), null);

      expect(affected).toStrictEqual([]);
      expect(callsTo(calls, "connectorResource.updateMany")).toStrictEqual([]);
    }),
  );
});

describe("webReferenceDetailsOfPage", () => {
  it("maps a ready page with its favicon", () => {
    expect(webReferenceDetailsOfPage(PAGE, PAGE.favicon)).toStrictEqual({
      provider: "web",
      kind: "page",
      identifier: PAGE.normalizedUrl,
      url: PAGE.normalizedUrl,
      title: "A page",
      description: "About a page",
      webPageId: PAGE.id,
      host: "example.com",
      siteName: "Example",
      ogType: "article",
      publishedAt: "2026-09-20T00:00:00.000Z",
      author: "Mira Chen",
      lang: "en",
      contentType: "text/html",
      canonicalUrl: null,
      finalUrl: "https://www.example.com/a",
      image: { key: "web/pages/web_page_1/abc", width: 1200, height: 630 },
      favicon: { id: "favicon_1", key: "web/favicons/favicon_1/def" },
      crawlStatus: "ready",
      failure: null,
      fetchedAt: NOW.toISOString(),
    });
  });

  it("falls back to the seed title and drops an untransformed image and icon", () => {
    const pending = {
      ...PAGE,
      status: "Pending" as const,
      title: null,
      seedTitle: "Pasted title",
      publishedAt: null,
      seedPublishedAt: NOW,
      imageWidth: null,
      fetchedAt: null,
    };

    expect(webReferenceDetailsOfPage(pending, { ...FAVICON, iconKey: null })).toMatchObject({
      title: "Pasted title",
      publishedAt: NOW.toISOString(),
      image: null,
      favicon: null,
      crawlStatus: "pending",
      fetchedAt: null,
    });
  });
});
