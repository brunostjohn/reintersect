import type { LinksIndexDocument } from "@reintersect/effect/types";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchError, MeilisearchWaitForTaskCause } from "@reintersect/effect/errors";
import { MeilisearchService, WebPages } from "@reintersect/effect/services";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { Array, ConfigProvider, Effect, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import { WebPageSummaryScheduler } from "#services/webPageSummaryScheduling";
import { linkDocumentId } from "./linkDocuments";
import { ReindexLinksInMeilisearch } from "./reindexLinksInMeilisearch";

const scheduledSummaries: { readonly webPageId: string; readonly version: number }[] = [];

const SummaryRecorderLayer = Layer.succeed(WebPageSummaryScheduler, {
  scheduleSummary: (options) => Effect.sync(() => void scheduledSummaries.push(options)),
});

const SHARED_AT = new Date("2026-09-20T10:00:00.000Z");
const REFERENCE = { externalRef: "web:example.com/launch", organizationId: "org-1" };
const ORPHAN_ID = "link_00000000000000000000000000000000";

const LINK_RECORD = {
  description: "How the launch went.",
  externalRef: REFERENCE.externalRef,
  id: "resource-1",
  occurrences: [
    {
      agentConversation: null,
      authorMemberId: "member-poster",
      createdAt: SHARED_AT,
      post: { teamId: "team-1" },
      reply: null,
      sourceKind: "post",
      teamBookmark: null,
    },
  ],
  organizationId: "org-1",
  title: "Launch notes",
  url: "https://example.com/launch",
  webPage: {
    canonicalUrl: null,
    description: "How the launch went.",
    finalUrl: null,
    id: "page-1",
    imageKey: "web/images/page-1.jpg",
    normalizedUrl: "https://example.com/launch",
    publishedAt: null,
    seedPublishedAt: null,
    siteName: "Example",
    title: "Launch notes",
  },
  webPageId: "page-1",
};

const vectorEmbeddingError = new MeilisearchError({
  cause: new MeilisearchWaitForTaskCause({
    errorCode: Option.some("vector_embedding_error"),
    message: "Meilisearch task 0 finished with status failed",
    originalError: Option.none(),
    taskStatus: Option.some("failed"),
    taskUid: 0,
  }),
});

const EmbeddingFailsWithThumbnailsLayer = Layer.effect(
  MeilisearchService,
  Effect.gen(function* () {
    const meilisearch = yield* MeilisearchService;
    const fixture = yield* MeilisearchTest;
    const settledCount = yield* Ref.make(0);

    return MeilisearchService.make({
      ...meilisearch,
      waitForTask: (taskUid, timeout) =>
        Effect.gen(function* () {
          const links = yield* fixture.getLinks;
          const batch = links.added.slice(yield* Ref.getAndSet(settledCount, links.added.length));

          return yield* Effect.if(
            Array.some(batch, (document) => document.thumbnailUrl !== undefined),
            {
              onFalse: () => meilisearch.waitForTask(taskUid, timeout),
              onTrue: () => Effect.fail(vectorEmbeddingError),
            },
          );
        }),
    });
  }),
).pipe(Layer.provideMerge(MeilisearchTestLayer));

const prisma = Layer.succeed(PrismaService, {
  connectorResource: { findMany: vi.fn(() => Effect.succeed([LINK_RECORD])) },
  webPageContent: {
    findUnique: vi.fn(() => Effect.succeed(null)),
    findMany: vi.fn(() =>
      Effect.succeed([
        { webPageId: "page-1", version: 3, partCount: 2, summarizedVersion: 2 },
        { webPageId: "page-2", version: 1, partCount: 1, summarizedVersion: 1 },
      ]),
    ),
  },
} as never);

const inProduction = Effect.withConfigProvider(
  ConfigProvider.fromMap(
    new Map([
      ["APP_STAGE", "production"],
      ["ASSET_THUMBNAIL_SIGNING_SECRET", "thumbnail-secret"],
    ]),
  ),
);

describe("ReindexLinksInMeilisearch", () => {
  it.effect("rewrites a page without thumbnails and removes orphaned links", () =>
    Effect.gen(function* () {
      const fixture = yield* MeilisearchTest;

      yield* fixture.setDocumentIds("links", [ORPHAN_ID, linkDocumentId(REFERENCE)]);
      yield* ReindexLinksInMeilisearch.run({}, Option.none());

      const links = yield* fixture.getLinks;
      const [withThumbnail, degraded] = links.added;
      expect(withThumbnail?.thumbnailUrl).toBeDefined();
      expect(degraded).toMatchObject<Partial<LinksIndexDocument>>({
        id: linkDocumentId(REFERENCE),
      });
      expect(degraded).not.toHaveProperty("thumbnailUrl");
      expect(links.deleted).toEqual([ORPHAN_ID]);
      expect(yield* fixture.getDocumentIds("links")).toEqual([linkDocumentId(REFERENCE)]);
      expect(scheduledSummaries).toEqual([{ webPageId: "page-1", version: 3 }]);
    }).pipe(
      inProduction,
      Effect.provide(
        Layer.mergeAll(
          EmbeddingFailsWithThumbnailsLayer,
          KeyValueStore.layerMemory,
          prisma,
          SummaryRecorderLayer,
          WebPages.Default.pipe(Layer.provide(prisma)),
        ),
      ),
    ),
  );
});
