import { Array, Effect, type Option, Ref, Schema, Struct } from "effect";
import { createJob } from "#lib/jobs/index";
import { SearchSyncScheduler } from "#services/searchSync";
import {
  isVectorEmbeddingError,
  loadAssetDocumentsPage,
  loadLiveAssetDocumentIds,
} from "./assetDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexAssetsInMeilisearch = createJob({
  id: "reindex-assets-in-meilisearch",
  payload: Schema.Struct({}),
  run: Effect.fn("ReindexAssetsInMeilisearchJob.run")(function* (_payload, _mutationId) {
    const searchSync = yield* SearchSyncScheduler;

    const underived = yield* Ref.make<ReadonlyArray<string>>(Array.empty());

    yield* rebuildMeilisearchIndex({
      indexName: "assets",
      loadLiveDocumentIds: loadLiveAssetDocumentIds,
      loadPage: (cursor: Option.Option<string>) =>
        loadAssetDocumentsPage(cursor).pipe(
          Effect.tap((page) => Ref.update(underived, Array.appendAll(page.underived))),
        ),
      pageWriteFallback: {
        degrade: (document) => Struct.omit(document, "thumbnailUrl"),
        when: isVectorEmbeddingError,
      },
      selectIndex: ({ assets }) => assets,
    });

    const pending = yield* Ref.get(underived);
    yield* Effect.logInfo("Scheduling asset derivation after the assets reindex", {
      count: pending.length,
    });
    yield* Effect.forEach(pending, (fileUploadId) => searchSync.scheduleAssetSync(fileUploadId), {
      discard: true,
    });
  }),
  concurrency: 1,
});
