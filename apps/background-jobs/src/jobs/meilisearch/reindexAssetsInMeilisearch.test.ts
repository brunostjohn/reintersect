import type { AssetsIndexDocument } from "@reintersect/effect/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchError, MeilisearchWaitForTaskCause } from "@reintersect/effect/errors";
import { MeilisearchService } from "@reintersect/effect/services";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Exit, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import { SearchSyncScheduler } from "#services/searchSync";
import { ReindexAssetsInMeilisearch } from "./reindexAssetsInMeilisearch";

const mocks = vi.hoisted(() => ({
  loadAssetDocumentsPage: vi.fn(),
  loadLiveAssetDocumentIds: vi.fn(),
}));

vi.mock("./assetDocuments", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./assetDocuments")>()),
  loadAssetDocumentsPage: mocks.loadAssetDocumentsPage,
  loadLiveAssetDocumentIds: mocks.loadLiveAssetDocumentIds,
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

const makeSchedulerLayer = (scheduled: string[]) =>
  Layer.merge(
    Layer.succeed(PrismaService, {} as never),
    Layer.succeed(SearchSyncScheduler, {
      scheduleAssetSync: (fileUploadId: string) => Effect.sync(() => scheduled.push(fileUploadId)),
    } as never),
  );

const mockSinglePage = () => {
  mocks.loadAssetDocumentsPage.mockImplementation(() =>
    Effect.succeed({
      documents: PAGE_DOCUMENTS,
      nextCursor: Option.none(),
      skipped: [],
      underived: ["file-2"],
    }),
  );
  mocks.loadLiveAssetDocumentIds.mockImplementation((ids: ReadonlyArray<string>) =>
    Effect.succeed(Array.filter(ids, (id) => id !== "file-orphan")),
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
