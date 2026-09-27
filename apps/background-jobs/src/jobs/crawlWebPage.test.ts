import type { LinkFetchError } from "@reintersect/effect/errors";
import type { FirecrawlScrape, LinkImage, LinkPage } from "@reintersect/effect/services";
import type { CrawlWebPagePayload } from "#jobs/crawlWebPage/types";
import type { TransformTarget } from "#jobs/transformImage/types";
import { createHash } from "node:crypto";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import {
  ImageProbeCause,
  ImageTransformError,
  LinkBlockedError,
  LinkTooLargeError,
  LinkUnreachableError,
  LinkUpstreamStatusError,
} from "@reintersect/effect/errors";
import { webFaviconKey, webPageImageKey } from "@reintersect/effect/imageVariants";
import { webRef } from "@reintersect/effect/schema";
import {
  Firecrawl,
  FirecrawlError,
  FirecrawlNotConfiguredCause,
  FirecrawlScrapeCause,
  ImageTransform,
  LinkFetcher,
  WebPages,
} from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest, S3Test, S3TestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Context, Effect, Layer, Option, Ref, TestClock } from "effect";
import { CrawlWebPage } from "#jobs/crawlWebPage";
import { ConnectorSchedulerLive } from "#memory/connectorScheduler";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";
import { SearchSyncSchedulerLive } from "#services/searchSyncScheduler";
import { WebPageSummarySchedulerLive } from "#services/webPageSummaryScheduler";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const PAGE_URL = "https://example.com/article";
const PDF_URL = "https://example.com/files/Quarterly%20plan.pdf";
const OG_IMAGE_URL = "https://cdn.example.com/og.png";
const APPLE_ICON_URL = "https://example.com/apple.png";
const ORIGIN_ICON_URL = "https://example.com/favicon.ico";
const HOST = "example.com";
const REQUESTER = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const PARAGRAPH =
  "The extraction window now stops at sixty thousand characters, so long threads no longer push the model past its budget. Older messages fall back to summaries, and the newest replies keep their full text so nothing recent is lost. ";

type PageFailure =
  | LinkBlockedError
  | LinkTooLargeError
  | LinkUnreachableError
  | LinkUpstreamStatusError;

interface WebFixture {
  readonly pages: Readonly<Record<string, LinkPage | PageFailure>>;
  readonly images?: Readonly<Record<string, LinkImage | LinkFetchError>>;
  readonly firecrawl?: Readonly<Record<string, FirecrawlScrape>>;
}

class CrawlRecorder extends Context.Tag("test/CrawlRecorder")<
  CrawlRecorder,
  {
    readonly pageFetches: Ref.Ref<ReadonlyArray<string>>;
    readonly imageFetches: Ref.Ref<ReadonlyArray<string>>;
    readonly scrapes: Ref.Ref<ReadonlyArray<string>>;
    readonly transforms: Ref.Ref<ReadonlyArray<TransformTarget>>;
  }
>() {}

const encode = (text: string) => new TextEncoder().encode(text);

const imageBytes = (width: number, height: number) => encode(`img:${width}x${height}`);

const png = (url: string, width: number, height: number): LinkImage => ({
  finalUrl: url,
  bytes: imageBytes(width, height),
  contentType: "image/png",
});

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

const htmlPage = (head: string): LinkPage => ({
  finalUrl: PAGE_URL,
  contentType: "text/html; charset=utf-8",
  kind: "html",
  html: `<html lang="en"><head><title>Fallback title</title>${head}</head><body><article><h1>Cap the memory window</h1><p>${PARAGRAPH.repeat(3)}</p><p>${PARAGRAPH.repeat(2)}</p></article></body></html>`,
  truncated: false,
});

const ARTICLE_HEAD = [
  '<meta property="og:title" content="Cap the memory window">',
  '<meta property="og:description" content="How the extraction window stops at 60000 characters.">',
  '<meta property="og:site_name" content="Example Blog">',
  `<meta property="og:image" content="${OG_IMAGE_URL}">`,
  `<link rel="apple-touch-icon" sizes="180x180" href="/apple.png">`,
].join("");

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const icoWithPng = (width: number) => {
  const image = Uint8Array.from([...PNG_SIGNATURE, ...imageBytes(width, width)]);
  const bytes = new Uint8Array(22 + image.byteLength);
  const view = new DataView(bytes.buffer);

  view.setUint16(2, 1, true);
  view.setUint16(4, 1, true);
  view.setUint8(6, width);
  view.setUint8(7, width);
  view.setUint32(14, image.byteLength, true);
  view.setUint32(18, 22, true);
  bytes.set(image, 22);

  return bytes;
};

const pdfBytes = (line: string) => {
  const stream = `BT\n/F1 10 Tf\n20 780 Td\n(${line}) Tj\nET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [4 0 R] /Count 1 >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  const header = "%PDF-1.4\n";
  const bodies = objects.map((object, index) => `${index + 1} 0 obj\n${object}\nendobj\n`);
  const offsets = Array.scan(
    bodies,
    Buffer.byteLength(header),
    (offset, body) => offset + Buffer.byteLength(body),
  );
  const xref = [
    "xref",
    `0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...bodies.map((_, index) => `${String(offsets[index]).padStart(10, "0")} 00000 n `),
    "trailer",
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    "startxref",
    String(offsets[bodies.length]),
    "%%EOF",
  ].join("\n");

  return new Uint8Array(Buffer.from(`${header}${bodies.join("")}${xref}\n`, "latin1"));
};

const answer = <A, E>(value: A | E | undefined, missing: () => E): Effect.Effect<A, E> => {
  if (value === undefined) return Effect.fail(missing());
  if (value instanceof Error) return Effect.fail(value as E);

  return Effect.succeed(value as A);
};

const unreachable = () => new LinkUnreachableError({ host: HOST, message: "No fixture" });

const fakesLayer = (fixture: WebFixture) =>
  Layer.mergeAll(
    Layer.effect(
      LinkFetcher,
      Effect.gen(function* () {
        const recorder = yield* CrawlRecorder;

        return LinkFetcher.make({
          fetchPage: (url: string) =>
            Ref.update(recorder.pageFetches, Array.append(url)).pipe(
              Effect.zipRight(answer<LinkPage, PageFailure>(fixture.pages[url], unreachable)),
            ),
          fetchImage: (url: string, { maxBytes }: { readonly maxBytes: number }) =>
            Ref.update(recorder.imageFetches, Array.append(url)).pipe(
              Effect.zipRight(
                answer<LinkImage, LinkFetchError>(fixture.images?.[url], unreachable),
              ),
              Effect.map((image) => ({ ...image, bytes: new Uint8Array(image.bytes) })),
              Effect.filterOrFail(
                ({ bytes }) => bytes.byteLength <= maxBytes,
                () => new LinkTooLargeError({ host: HOST, limitBytes: maxBytes, message: "Big" }),
              ),
            ),
        });
      }),
    ),
    Layer.effect(
      Firecrawl,
      Effect.gen(function* () {
        const recorder = yield* CrawlRecorder;

        return Firecrawl.make({
          scrapeMarkdown: (url: string) =>
            Ref.update(recorder.scrapes, Array.append(url)).pipe(
              Effect.zipRight(
                Option.match(Option.fromNullable(fixture.firecrawl), {
                  onNone: () =>
                    Effect.fail(
                      new FirecrawlError({
                        message: "Not configured",
                        cause: new FirecrawlNotConfiguredCause(),
                        retryable: false,
                      }),
                    ),
                  onSome: (pages) =>
                    Option.match(Option.fromNullable(pages[url]), {
                      onNone: () =>
                        Effect.fail(
                          new FirecrawlError({
                            message: "Scrape failed",
                            cause: new FirecrawlScrapeCause({
                              originalError: "missing",
                              status: 404,
                            }),
                            retryable: false,
                          }),
                        ),
                      onSome: Effect.succeed,
                    }),
                }),
              ),
            ),
        });
      }),
    ),
    Layer.effect(
      ImageTransformScheduler,
      Effect.map(CrawlRecorder, (recorder) => ({
        scheduleTransform: (target: TransformTarget) =>
          Ref.update(recorder.transforms, Array.append(target)),
      })),
    ),
    Layer.succeed(ImageTransform, {
      readRgba: () => Effect.die("unused"),
      probe: (bytes: Uint8Array) =>
        Option.match(
          Option.fromNullable(/img:(\d+)x(\d+)/u.exec(new TextDecoder().decode(bytes))),
          {
            onNone: () =>
              Effect.fail(
                new ImageTransformError({
                  cause: new ImageProbeCause({ originalError: Option.none() }),
                }),
              ),
            onSome: ([, width, height]) =>
              Effect.succeed({
                width: Number(width),
                height: Number(height),
                format: "png",
                animated: false,
                pages: 1,
              }),
          },
        ),
      renderVariant: () => Effect.die("unused"),
      rasterizeVector: ({ size }) =>
        Effect.succeed({
          data: encode(`img:${size}x${size}`),
          width: size,
          height: size,
          contentType: "image/png" as const,
        }),
      encodeBlurhash: () => Effect.die("unused"),
    }),
  ).pipe(
    Layer.provideMerge(
      Layer.effect(
        CrawlRecorder,
        Effect.all({
          pageFetches: Ref.make<ReadonlyArray<string>>([]),
          imageFetches: Ref.make<ReadonlyArray<string>>([]),
          scrapes: Ref.make<ReadonlyArray<string>>([]),
          transforms: Ref.make<ReadonlyArray<TransformTarget>>([]),
        }),
      ),
    ),
  );

const testLayer = (fixture: WebFixture) => {
  const dbLayer = createAllDbsLayer({ seed: true });

  return Layer.mergeAll(
    dbLayer,
    WebPages.Default.pipe(Layer.provide(dbLayer)),
    S3TestLayer,
    AnalyticsTestLayer,
    ConnectorSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
    SearchSyncSchedulerLive.pipe(Layer.provide(BackgroundJobsTestLayer)),
    WebPageSummarySchedulerLive.pipe(Layer.provide(BackgroundJobsTestLayer)),
    fakesLayer(fixture),
  );
};

const scheduledRefreshes = Effect.map(
  BackgroundJobsTest,
  (scheduled) => scheduled.getScheduledJobs,
).pipe(
  Effect.flatten,
  Effect.map(Array.filter(({ jobId }) => jobId === "refresh-reference-contexts")),
);

const scheduledSummaries = Effect.map(
  BackgroundJobsTest,
  (scheduled) => scheduled.getScheduledJobs,
).pipe(Effect.flatten, Effect.map(Array.filter(({ jobId }) => jobId === "summarize-web-page")));

const crawl = (payload: Partial<CrawlWebPagePayload> = {}) =>
  CrawlWebPage.run(
    { normalizedUrl: PAGE_URL, trigger: "bind", requestedBy: REQUESTER, ...payload },
    Option.none(),
  );

const seedReference = (url: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectorResource.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        provider: "Web",
        externalRef: webRef(url),
        url,
        title: "",
        description: "",
        details: {},
      },
    }),
  );

const storedPage = (url: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.webPage.findUniqueOrThrow({
      where: { normalizedUrl: url },
      include: { favicon: true, content: true },
    }),
  );

const storedReference = (url: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectorResource.findUniqueOrThrow({
      where: {
        organizationId_externalRef: {
          organizationId: REINTERSECT_ORG_ID,
          externalRef: webRef(url),
        },
      },
    }),
  );

const capturedResolutions = Effect.map(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
  Effect.flatten,
  Effect.map(Array.filter(({ event }) => event === "web_reference_resolved")),
);

describe("CrawlWebPage", () => {
  it.effect("reuses a fresh page and only fans it out", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* CrawlRecorder;

      const page = yield* db.webPage.create({
        data: {
          normalizedUrl: PAGE_URL,
          url: PAGE_URL,
          status: "Ready",
          title: "Stored title",
          fetchedAt: new Date(0),
        },
      });

      yield* seedReference(PAGE_URL);
      yield* crawl({ trigger: "hover" });

      const reference = yield* storedReference(PAGE_URL);
      const events = yield* capturedResolutions;

      expect(yield* Ref.get(recorder.pageFetches)).toEqual([]);
      expect(reference.webPageId).toBe(page.id);
      expect(reference.title).toBe("Stored title");
      expect(yield* scheduledRefreshes).toEqual([]);
      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        trigger: "hover",
        outcome: "reused",
        failure_category: "none",
      });
    }).pipe(Effect.provide(testLayer({ pages: {} }))),
  );

  it.effect("crawls an HTML page with its image and favicon", () =>
    Effect.gen(function* () {
      const recorder = yield* CrawlRecorder;
      const s3 = yield* S3Test;

      yield* seedReference(PAGE_URL);
      yield* crawl();

      const page = yield* storedPage(PAGE_URL);
      const reference = yield* storedReference(PAGE_URL);
      const imageKey = webPageImageKey({
        webPageId: page.id,
        contentHash: sha256(imageBytes(1200, 630)),
      });
      const faviconId = page.faviconId ?? "";
      const iconKey = webFaviconKey({ faviconId, contentHash: sha256(imageBytes(180, 180)) });
      const uploads = yield* s3.getUploadedFiles;
      const events = yield* capturedResolutions;

      expect(page).toMatchObject({
        status: "Ready",
        title: "Cap the memory window",
        description: "How the extraction window stops at 60000 characters.",
        siteName: "Example Blog",
        lang: "en",
        imageSourceUrl: OG_IMAGE_URL,
        imageKey,
        imageWidth: 1200,
        imageHeight: 630,
        version: 1,
      });
      expect(page.favicon).toMatchObject({
        host: HOST,
        iconKey,
        sourceUrl: APPLE_ICON_URL,
        width: 180,
        attempts: 0,
      });
      expect(page.content).toMatchObject({ source: "readability", truncated: false });
      expect(page.content?.text).toContain("sixty thousand characters");
      expect(Array.map(uploads, ({ bucket, key }) => ({ bucket, key }))).toEqual([
        { bucket: "aphrodite", key: imageKey },
        { bucket: "aphrodite", key: iconKey },
      ]);
      expect(yield* Ref.get(recorder.transforms)).toEqual([
        { _tag: "favicon", faviconId },
        { _tag: "link", webPageId: page.id },
      ]);
      expect(reference.webPageId).toBe(page.id);
      expect(reference.title).toBe("Cap the memory window");
      expect(reference.details).toMatchObject({ crawlStatus: "ready" });
      expect(yield* scheduledRefreshes).toEqual([
        expect.objectContaining({
          payload: { organizationId: REINTERSECT_ORG_ID, externalRef: webRef(PAGE_URL) },
          options: expect.objectContaining({
            delay: 30_000,
            deduplication: expect.objectContaining({
              id: `reference-contexts-refresh:${REINTERSECT_ORG_ID}:${webRef(PAGE_URL)}`,
              ttl: 60_000,
            }),
          }),
        }),
      ]);
      expect(events[0]?.properties).toMatchObject({
        trigger: "bind",
        outcome: "ready",
        content_source: "readability",
        has_image: true,
        has_favicon: true,
      });
    }).pipe(
      Effect.provide(
        testLayer({
          pages: { [PAGE_URL]: htmlPage(ARTICLE_HEAD) },
          images: {
            [OG_IMAGE_URL]: png(OG_IMAGE_URL, 1200, 630),
            [APPLE_ICON_URL]: png(APPLE_ICON_URL, 180, 180),
          },
        }),
      ),
    ),
  );

  it.effect("reads a PDF and names it after its file", () =>
    Effect.gen(function* () {
      yield* crawl({ normalizedUrl: PDF_URL });

      const page = yield* storedPage(PDF_URL);

      expect(page).toMatchObject({
        status: "Ready",
        title: "Quarterly plan.pdf",
        contentType: "application/pdf",
        imageKey: null,
      });
      expect(page.content?.source).toBe("pdf");
      expect(page.content?.text).toContain("Ship the memory window");
      expect(page.content?.partCount).toBe(1);
      expect(
        yield* Effect.flatMap(PrismaService, (db) =>
          db.webPageContentPart.findMany({ where: { webPageId: page.id } }),
        ),
      ).toEqual([
        expect.objectContaining({ index: 0, version: 1, label: "Ship the memory window" }),
      ]);
      expect(yield* scheduledSummaries).toEqual([
        expect.objectContaining({
          payload: { webPageId: page.id },
          options: expect.objectContaining({ deduplication: { id: `web-summary:${page.id}:1` } }),
        }),
      ]);
    }).pipe(
      Effect.provide(
        testLayer({
          pages: {
            [PDF_URL]: {
              finalUrl: PDF_URL,
              contentType: "application/pdf",
              kind: "pdf",
              bytes: pdfBytes("Ship the memory window"),
              truncated: false,
            },
          },
        }),
      ),
    ),
  );

  it.effect("records an unreadable PDF as unsupported", () =>
    Effect.gen(function* () {
      yield* crawl({ normalizedUrl: PDF_URL });

      expect(yield* storedPage(PDF_URL)).toMatchObject({
        status: "Failed",
        failure: "unsupported",
      });
    }).pipe(
      Effect.provide(
        testLayer({
          pages: {
            [PDF_URL]: {
              finalUrl: PDF_URL,
              contentType: "application/pdf",
              kind: "pdf",
              bytes: encode("not a pdf"),
              truncated: false,
            },
          },
        }),
      ),
    ),
  );

  it.effect("keeps a blocked page terminal", () =>
    Effect.gen(function* () {
      const recorder = yield* CrawlRecorder;

      yield* seedReference(PAGE_URL);
      yield* crawl();
      yield* TestClock.adjust("2 hours");
      yield* crawl();

      expect(yield* storedPage(PAGE_URL)).toMatchObject({
        status: "Failed",
        failure: "blocked",
        attempts: 1,
      });
      expect((yield* storedReference(PAGE_URL)).details).toMatchObject({
        crawlStatus: "failed",
        failure: "blocked",
      });
      expect(yield* Ref.get(recorder.pageFetches)).toEqual([PAGE_URL]);
      expect(
        Array.map(yield* capturedResolutions, ({ properties }) => properties?.outcome),
      ).toEqual(["failed", "reused"]);
    }).pipe(
      Effect.provide(
        testLayer({
          pages: { [PAGE_URL]: new LinkBlockedError({ host: HOST, message: "Private address" }) },
        }),
      ),
    ),
  );

  it.effect("counts a page that answers 404 twice", () =>
    Effect.gen(function* () {
      const recorder = yield* CrawlRecorder;

      yield* crawl();
      yield* TestClock.adjust("2 hours");
      yield* crawl();

      expect(yield* storedPage(PAGE_URL)).toMatchObject({
        status: "Failed",
        failure: "not_found",
        upstreamStatus: 404,
        attempts: 2,
      });
      expect(yield* Ref.get(recorder.pageFetches)).toEqual([PAGE_URL, PAGE_URL]);
    }).pipe(
      Effect.provide(
        testLayer({
          pages: {
            [PAGE_URL]: new LinkUpstreamStatusError({ host: HOST, status: 404, message: "Gone" }),
          },
        }),
      ),
    ),
  );

  it.effect("falls back to Firecrawl when the site answers 403", () =>
    Effect.gen(function* () {
      const recorder = yield* CrawlRecorder;

      yield* crawl();

      const page = yield* storedPage(PAGE_URL);

      expect(page).toMatchObject({
        status: "Ready",
        title: "Firecrawl title",
        description: "Seen through Firecrawl",
        imageSourceUrl: OG_IMAGE_URL,
      });
      expect(page.content).toMatchObject({ source: "firecrawl" });
      expect(page.content?.text).toBe("Heading\nSome body text");
      expect(yield* Ref.get(recorder.scrapes)).toEqual([PAGE_URL]);
    }).pipe(
      Effect.provide(
        testLayer({
          pages: {
            [PAGE_URL]: new LinkUpstreamStatusError({ host: HOST, status: 403, message: "Denied" }),
          },
          images: { [OG_IMAGE_URL]: png(OG_IMAGE_URL, 1200, 630) },
          firecrawl: {
            [PAGE_URL]: {
              markdown: "# Heading\n\nSome **body** text",
              title: "Firecrawl title",
              description: "Seen through Firecrawl",
              ogImage: OG_IMAGE_URL,
            },
          },
        }),
      ),
    ),
  );

  it.effect("leaves an unchanged image alone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* CrawlRecorder;
      const s3 = yield* S3Test;

      const seeded = yield* db.webPage.create({
        data: { normalizedUrl: PAGE_URL, url: PAGE_URL, status: "Ready", fetchedAt: new Date(0) },
      });
      const imageKey = webPageImageKey({
        webPageId: seeded.id,
        contentHash: sha256(imageBytes(1200, 630)),
      });

      yield* db.webPage.update({
        where: { id: seeded.id },
        data: { imageKey, imageWidth: 1200, imageHeight: 630, imageTransformedAt: new Date(0) },
      });
      yield* crawl({ force: true });

      const uploads = yield* s3.getUploadedFiles;
      const transforms = yield* Ref.get(recorder.transforms);

      expect((yield* storedPage(PAGE_URL)).imageKey).toBe(imageKey);
      expect(Array.map(uploads, ({ key }) => key)).not.toContain(imageKey);
      expect(Array.filter(transforms, ({ _tag }) => _tag === "link")).toEqual([]);
    }).pipe(
      Effect.provide(
        testLayer({
          pages: { [PAGE_URL]: htmlPage(ARTICLE_HEAD) },
          images: { [OG_IMAGE_URL]: png(OG_IMAGE_URL, 1200, 630) },
        }),
      ),
    ),
  );

  it.effect("drops an image over the size cap", () =>
    Effect.gen(function* () {
      yield* crawl();

      expect(yield* storedPage(PAGE_URL)).toMatchObject({ status: "Ready", imageKey: null });
    }).pipe(
      Effect.provide(
        testLayer({
          pages: { [PAGE_URL]: htmlPage(ARTICLE_HEAD) },
          images: {
            [OG_IMAGE_URL]: {
              finalUrl: OG_IMAGE_URL,
              contentType: "image/png",
              bytes: new Uint8Array(3 * 1024 * 1024 + 1),
            },
          },
        }),
      ),
    ),
  );

  it.effect("drops an image smaller than a card", () =>
    Effect.gen(function* () {
      yield* crawl();

      expect(yield* storedPage(PAGE_URL)).toMatchObject({ status: "Ready", imageKey: null });
    }).pipe(
      Effect.provide(
        testLayer({
          pages: { [PAGE_URL]: htmlPage(ARTICLE_HEAD) },
          images: { [OG_IMAGE_URL]: png(OG_IMAGE_URL, 150, 80) },
        }),
      ),
    ),
  );

  it.effect("stores the PNG inside an ICO favicon", () =>
    Effect.gen(function* () {
      const s3 = yield* S3Test;

      yield* crawl();

      const page = yield* storedPage(PAGE_URL);
      const uploads = yield* s3.getUploadedFiles;

      expect(page.favicon).toMatchObject({
        sourceUrl: ORIGIN_ICON_URL,
        width: 48,
        height: 48,
        failure: null,
      });
      expect(Array.map(uploads, ({ contentType, key }) => ({ contentType, key }))).toEqual([
        { contentType: "image/png", key: page.favicon?.iconKey },
      ]);
    }).pipe(
      Effect.provide(
        testLayer({
          pages: { [PAGE_URL]: htmlPage("") },
          images: {
            [ORIGIN_ICON_URL]: {
              finalUrl: ORIGIN_ICON_URL,
              contentType: "image/x-icon",
              bytes: icoWithPng(48),
            },
          },
        }),
      ),
    ),
  );

  it.effect("skips a favicon fetched within the last month", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* CrawlRecorder;

      const favicon = yield* db.webFavicon.create({
        data: { host: HOST, iconKey: "web/favicons/known/abc", fetchedAt: new Date(0) },
      });

      yield* crawl();

      expect((yield* storedPage(PAGE_URL)).faviconId).toBe(favicon.id);
      expect(yield* Ref.get(recorder.imageFetches)).toEqual([OG_IMAGE_URL]);
    }).pipe(
      Effect.provide(
        testLayer({
          pages: { [PAGE_URL]: htmlPage(ARTICLE_HEAD) },
          images: { [OG_IMAGE_URL]: png(OG_IMAGE_URL, 1200, 630) },
        }),
      ),
    ),
  );

  it.effect("rasterises an SVG favicon and stores the png", () =>
    Effect.gen(function* () {
      const s3 = yield* S3Test;

      yield* crawl();

      const page = yield* storedPage(PAGE_URL);
      const uploads = yield* s3.getUploadedFiles;

      expect(page.favicon).toMatchObject({
        sourceUrl: ORIGIN_ICON_URL,
        width: 128,
        height: 128,
        failure: null,
        attempts: 0,
      });
      expect(Array.map(uploads, ({ contentType, key }) => ({ contentType, key }))).toEqual([
        { contentType: "image/png", key: page.favicon?.iconKey },
      ]);
    }).pipe(
      Effect.provide(
        testLayer({
          pages: { [PAGE_URL]: htmlPage("") },
          images: {
            [ORIGIN_ICON_URL]: {
              finalUrl: ORIGIN_ICON_URL,
              contentType: "image/svg+xml",
              bytes: encode("<svg xmlns='http://www.w3.org/2000/svg'/>"),
            },
          },
        }),
      ),
    ),
  );

  it.effect("captures nothing without a requester or for the sweep", () =>
    Effect.gen(function* () {
      yield* crawl({ requestedBy: undefined });
      yield* crawl({ trigger: "sweep", force: true });

      expect(yield* capturedResolutions).toEqual([]);
    }).pipe(Effect.provide(testLayer({ pages: { [PAGE_URL]: htmlPage("") } }))),
  );
});
