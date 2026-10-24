import type { AssetPartsIndexDocument, AssetsIndexDocument } from "@reintersect/effect/types";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchError, MeilisearchWaitForTaskCause } from "@reintersect/effect/errors";
import { MeilisearchService } from "@reintersect/effect/services";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Exit, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import { DocumentSummaryScheduler } from "#services/documentSummaryScheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { ReindexAssetsInMeilisearch } from "./reindexAssetsInMeilisearch";

const mocks = vi.hoisted(() => ({
  loadAssetDocumentsPage: vi.fn(),
  loadAssetPartDocumentsPage: vi.fn(),
  loadLiveAssetDocumentIds: vi.fn(),
  loadLiveAssetPartDocumentIds: vi.fn(),
}));

vi.mock("./assetDocuments", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./assetDocuments")>()),
  loadAssetDocumentsPage: mocks.loadAssetDocumentsPage,
  loadLiveAssetDocumentIds: mocks.loadLiveAssetDocumentIds,
}));

vi.mock("./assetPartDocuments", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./assetPartDocuments")>()),
  loadAssetPartDocumentsPage: mocks.loadAssetPartDocumentsPage,
  loadLiveAssetPartDocumentIds: mocks.loadLiveAssetPartDocumentIds,
}));

const assetDocument = (id: string, thumbnailUrl?: string): AssetsIndexDocument => ({
  authorMemberId: "member-1",
  caption: "",
  createdAt: 1,
  embeddingText: `${id}.png.`,
  extractedText: "",
  fileName: `${id}.png`,
  fileSize: 1024,
  id,
  kind: "image",
  mimeType: "image/png",
  ocrText: "",
  orgId: "org-1",
  postId: "post-1",
  sharedWithCircles: [],
  sharedWithMembers: [],
  source: "post",
  teamId: "team-1",
  ...(thumbnailUrl === undefined ? {} : { thumbnailUrl }),
});

const PAGE_DOCUMENTS = [
  assetDocument("file-1", "https://api.example.test/asset/thumb/file-1/token"),
  assetDocument("file-2"),
];

const PART_DOCUMENT: AssetPartsIndexDocument = {
  authorMemberId: "member-1",
  createdAt: 1,
  fileName: "file-1.pdf",
  fileUploadId: "file-1",
  id: "file-1_0",
  index: 0,
  kind: "page",
  label: "Page 1",
  mimeType: "application/pdf",
  number: 1,
  orgId: "org-1",
  postId: "post-1",
  sharedWithCircles: [],
  sharedWithMembers: [],
  source: "post",
  teamId: "team-1",
  text: "Quarterly revenue grew.",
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

const makeEmbeddingFailureLayer = (fails: (batch: ReadonlyArray<AssetsIndexDocument>) => boolean) =>
  Layer.effect(
    MeilisearchService,
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchService;
      const fixture = yield* MeilisearchTest;
      const settledCount = yield* Ref.make(0);

      return MeilisearchService.make({
        ...meilisearch,
        waitForTask: (taskUid, timeout) =>
          Effect.gen(function* () {
            const assets = yield* fixture.getAssets;
            const batch = assets.added.slice(
              yield* Ref.getAndSet(settledCount, assets.added.length),
            );

            return yield* Effect.if(fails(batch), {
              onFalse: () => meilisearch.waitForTask(taskUid, timeout),
              onTrue: () => Effect.fail(vectorEmbeddingError),
            });
          }),
      });
    }),
  ).pipe(Layer.provideMerge(MeilisearchTestLayer));

const EmbeddingFailsWithThumbnailsLayer = makeEmbeddingFailureLayer((batch) =>
  Array.some(batch, (document) => document.thumbnailUrl !== undefined),
);

const EmbeddingAlwaysFailsLayer = makeEmbeddingFailureLayer(Array.isNonEmptyReadonlyArray);

const makeSchedulerLayer = (scheduled: string[], summaries: string[] = []) =>
  Layer.mergeAll(
    KeyValueStore.layerMemory,
    Layer.succeed(PrismaService, {} as never),
    Layer.succeed(SearchSyncScheduler, {
      scheduleAssetSync: (fileUploadId: string) => Effect.sync(() => scheduled.push(fileUploadId)),
    } as never),
    Layer.succeed(DocumentSummaryScheduler, {
      scheduleSummary: ({ derivationRevision, fileUploadId }) =>
        Effect.sync(() => summaries.push(`${fileUploadId}-${derivationRevision}`)),
    }),
  );

const mockSinglePage = () => {
  mocks.loadAssetDocumentsPage.mockImplementation(() =>
    Effect.succeed({
      documents: PAGE_DOCUMENTS,
      nextCursor: Option.none(),
      skipped: [],
      underived: ["file-2"],
      unsummarized: [{ derivationRevision: 3, fileUploadId: "file-1" }],
    }),
  );
  mocks.loadLiveAssetDocumentIds.mockImplementation((ids: ReadonlyArray<string>) =>
    Effect.succeed(Array.filter(ids, (id) => id !== "file-orphan")),
  );
  mocks.loadAssetPartDocumentsPage.mockImplementation(() =>
    Effect.succeed({ documents: [PART_DOCUMENT], nextCursor: Option.none(), skipped: [] }),
  );
  mocks.loadLiveAssetPartDocumentIds.mockImplementation((ids: ReadonlyArray<string>) =>
    Effect.succeed(Array.filter(ids, (id) => id !== "file-orphan_0")),
  );
};

describe("ReindexAssetsInMeilisearch", () => {
  it.effect("reindexes a page without thumbnails after a vector embedding failure", () => {
    const scheduled: string[] = [];

    mockSinglePage();

    return Effect.gen(function* () {
      const fixture = yield* MeilisearchTest;

      yield* fixture.setDocumentIds("assets", ["file-1", "file-2", "file-orphan"]);
      const exit = yield* Effect.exit(ReindexAssetsInMeilisearch.run({}, Option.none()));

      const assets = yield* fixture.getAssets;
      expect(exit).toEqual(Exit.void);
      expect(assets.added.slice(0, 2)).toEqual(PAGE_DOCUMENTS);
      expect(assets.added.slice(2)).toEqual([assetDocument("file-1"), assetDocument("file-2")]);
      expect(assets.deleted).toEqual(["file-orphan"]);
      expect(scheduled).toEqual(["file-2"]);
    }).pipe(
      Effect.provide(Layer.merge(EmbeddingFailsWithThumbnailsLayer, makeSchedulerLayer(scheduled))),
    );
  });

  it.effect("rebuilds the parts index and removes parts of files that are gone", () => {
    const scheduled: string[] = [];

    mockSinglePage();

    return Effect.gen(function* () {
      const fixture = yield* MeilisearchTest;

      yield* fixture.setDocumentIds("assetParts", ["file-1_0", "file-orphan_0"]);
      yield* ReindexAssetsInMeilisearch.run({}, Option.none());

      const parts = yield* fixture.getAssetParts;
      expect(parts.added).toEqual([PART_DOCUMENT]);
      expect(parts.deleted).toEqual(["file-orphan_0"]);
    }).pipe(Effect.provide(Layer.merge(MeilisearchTestLayer, makeSchedulerLayer(scheduled))));
  });

  it.effect("schedules a summary for every derived document whose summary is behind", () => {
    const scheduled: string[] = [];
    const summaries: string[] = [];

    mockSinglePage();

    return Effect.gen(function* () {
      yield* ReindexAssetsInMeilisearch.run({}, Option.none());

      expect(summaries).toEqual(["file-1-3"]);
      expect(scheduled).toEqual(["file-2"]);
    }).pipe(
      Effect.provide(Layer.merge(MeilisearchTestLayer, makeSchedulerLayer(scheduled, summaries))),
    );
  });

  it.effect("fails the job after one degraded retry of the page", () => {
    const scheduled: string[] = [];

    mockSinglePage();

    return Effect.gen(function* () {
      const fixture = yield* MeilisearchTest;

      const exit = yield* Effect.exit(ReindexAssetsInMeilisearch.run({}, Option.none()));

      expect(exit).toEqual(Exit.fail(vectorEmbeddingError));
      expect((yield* fixture.getAssets).added).toHaveLength(4);
      expect(scheduled).toEqual([]);
    }).pipe(Effect.provide(Layer.merge(EmbeddingAlwaysFailsLayer, makeSchedulerLayer(scheduled))));
  });
});
