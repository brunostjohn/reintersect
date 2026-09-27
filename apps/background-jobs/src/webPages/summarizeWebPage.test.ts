import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { webRef } from "@reintersect/effect/schema";
import { AiObservability } from "@reintersect/effect/services";
import { Array, Effect, Layer } from "effect";
import { SearchSyncSchedulerLive } from "#services/searchSyncScheduler";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { seedWebPage, webPageToolLayer } from "#testFixtures/webPages";
import { deriveWebPageParts } from "#webPages/deriveWebPageParts";
import { summarizeWebPage } from "#webPages/summarizeWebPage";

const URL = "https://example.com/pricing";

const testLayer = () =>
  Layer.mergeAll(
    webPageToolLayer(),
    SearchSyncSchedulerLive.pipe(Layer.provide(BackgroundJobsTestLayer)),
    Layer.succeed(AiObservability, {} as never),
    Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
  );

const storedContent = (webPageId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.webPageContent.findUniqueOrThrow({ where: { webPageId } }),
  );

const scheduledLinkSyncs = Effect.flatMap(BackgroundJobsTest, (test) => test.getScheduledJobs).pipe(
  Effect.map(Array.filter(({ jobId }) => jobId === "sync-link-to-meilisearch")),
);

describe("deriveWebPageParts", () => {
  it.effect("replaces the stored sections and counts them", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const page = yield* seedWebPage({ url: URL, text: "Pricing\nThe Team plan costs $96." });

      yield* deriveWebPageParts(page.id);
      yield* db.webPageContent.update({
        where: { webPageId: page.id },
        data: { text: "Plans\nNew prices.", version: 2 },
      });
      yield* deriveWebPageParts(page.id);

      const parts = yield* db.webPageContentPart.findMany({ where: { webPageId: page.id } });

      expect(parts).toEqual([
        expect.objectContaining({ index: 0, label: "Plans", version: 2, meta: null }),
      ]);
      expect((yield* storedContent(page.id)).partCount).toBe(1);
    }).pipe(Effect.provide(testLayer())),
  );
});

describe("summarizeWebPage", () => {
  it.effect("summarises a small page locally and re-embeds every workspace row", () =>
    Effect.gen(function* () {
      const page = yield* seedWebPage({
        url: URL,
        title: "Pricing",
        text: "Pricing\nThe Team plan costs $96 per seat per year.",
      });

      yield* summarizeWebPage(page.id);

      const content = yield* storedContent(page.id);

      expect(content).toMatchObject({
        partCount: 1,
        summarizedVersion: 1,
        summaryModel: null,
        summaryShort: "Pricing",
        summaryText: "Pricing The Team plan costs $96 per seat per year.",
      });
      expect(yield* scheduledLinkSyncs).toEqual([
        expect.objectContaining({
          payload: { organizationId: REINTERSECT_ORG_ID, externalRef: webRef(URL) },
        }),
      ]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("leaves a page whose summary is current alone", () =>
    Effect.gen(function* () {
      const page = yield* seedWebPage({
        url: URL,
        text: "Pricing\nBilled yearly.",
        summaryText: "Earlier summary.",
        summaryShort: "Earlier.",
      });

      yield* deriveWebPageParts(page.id);
      yield* summarizeWebPage(page.id);

      expect((yield* storedContent(page.id)).summaryText).toBe("Earlier summary.");
      expect(yield* scheduledLinkSyncs).toEqual([]);
    }).pipe(Effect.provide(testLayer())),
  );
});
