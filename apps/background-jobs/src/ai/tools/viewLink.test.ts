import { describe, expect, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import { BackgroundJobsTest } from "#testFixtures/backgroundJobs";
import { seedWebPage, WEB_PAGE_FETCHED_AT, webPageToolLayer } from "#testFixtures/webPages";
import { deriveWebPageParts } from "#webPages/deriveWebPageParts";
import { ViewLinkLive } from "./viewLink";

const SHORT_URL = "https://example.com/pricing";
const LONG_URL = "https://example.com/handbook";

const LONG_TEXT = Array.join(
  Array.makeBy(
    6,
    (index) => `Chapter ${index + 1}\n${`Chapter ${index + 1} explains the policy. `.repeat(90)}`,
  ),
  "\n\n",
);

const scheduledCrawls = Effect.flatMap(BackgroundJobsTest, (test) => test.getScheduledJobs).pipe(
  Effect.map(Array.filter(({ jobId }) => jobId === "crawl-web-page")),
);

describe("ViewLink", () => {
  it.effect("returns a short page whole with section markers", () =>
    Effect.gen(function* () {
      const page = yield* seedWebPage({
        url: SHORT_URL,
        title: "Pricing",
        text: "Pricing\nThe Team plan costs $96 per seat per year.",
      });

      yield* deriveWebPageParts(page.id);
      const view = yield* ViewLinkLive({ url: `${SHORT_URL}?utm_source=mail` });

      expect(view).toEqual({
        url: SHORT_URL,
        title: "Pricing",
        host: "example.com",
        fetchedAt: WEB_PAGE_FETCHED_AT.toISOString(),
        delivery: "text",
        text: "[section 1: Pricing]\nPricing\nThe Team plan costs $96 per seat per year.",
      });
    }).pipe(Effect.provide(webPageToolLayer())),
  );

  it.effect("opens a long page as an outline and reads a range of sections", () =>
    Effect.gen(function* () {
      const page = yield* seedWebPage({
        url: LONG_URL,
        title: "Handbook",
        text: LONG_TEXT,
        summaryText: "The handbook sets out six policies.",
        summaryShort: "Company handbook.",
      });

      yield* deriveWebPageParts(page.id);
      const outline = yield* ViewLinkLive({ url: LONG_URL });
      const range = yield* ViewLinkLive({ url: LONG_URL, section: 2, sectionEnd: 3 });
      const past = yield* ViewLinkLive({ url: LONG_URL, section: 40 });

      expect(outline).toMatchObject({
        delivery: "outline",
        summary: "The handbook sets out six policies.",
        shortSummary: "Company handbook.",
      });
      expect(outline.sections?.[0]).toMatchObject({ number: 1, label: "Chapter 1" });
      expect(outline.peek?.startsWith("Chapter 1")).toBe(true);
      expect(range).toMatchObject({ delivery: "text", range: { from: 2, to: 3 } });
      expect(range.text).toContain("[section 2: Chapter 2]");
      expect(range.text).toContain("[section 3: Chapter 3]");
      expect(range.text).not.toContain("[section 4:");
      expect(past).toMatchObject({ delivery: "unsupported" });
    }).pipe(Effect.provide(webPageToolLayer())),
  );

  it.effect("reads the stored text before its sections are derived", () =>
    Effect.gen(function* () {
      yield* seedWebPage({ url: SHORT_URL, text: "Pricing\nBilled yearly." });

      expect(yield* ViewLinkLive({ url: SHORT_URL })).toMatchObject({
        delivery: "text",
        text: "[section 1: Pricing]\nPricing\nBilled yearly.",
      });
    }).pipe(Effect.provide(webPageToolLayer())),
  );

  it.effect("refuses a page that is not a reference in this workspace", () =>
    Effect.gen(function* () {
      yield* seedWebPage({ url: SHORT_URL, text: "Pricing", reference: false });

      const view = yield* ViewLinkLive({ url: SHORT_URL });

      expect(view.delivery).toBe("unsupported");
      expect(view.note).toContain("not a reference in this workspace");
      expect(view.text).toBeUndefined();
    }).pipe(Effect.provide(webPageToolLayer())),
  );

  it.effect("asks for a crawl and reports a pending page", () =>
    Effect.gen(function* () {
      yield* seedWebPage({ url: SHORT_URL, status: "Pending" });

      const view = yield* ViewLinkLive({ url: SHORT_URL });

      expect(view.delivery).toBe("unsupported");
      expect(view.note).toContain("still reading this page");
      expect(yield* scheduledCrawls).toEqual([
        expect.objectContaining({
          payload: expect.objectContaining({ normalizedUrl: SHORT_URL, trigger: "agent" }),
        }),
      ]);
    }).pipe(Effect.provide(webPageToolLayer())),
  );

  it.effect("rejects an address it cannot read", () =>
    Effect.gen(function* () {
      expect(yield* ViewLinkLive({ url: "not a url" })).toMatchObject({
        delivery: "unsupported",
        note: "That is not a web address Reintersect can read.",
      });
    }).pipe(Effect.provide(webPageToolLayer())),
  );
});
