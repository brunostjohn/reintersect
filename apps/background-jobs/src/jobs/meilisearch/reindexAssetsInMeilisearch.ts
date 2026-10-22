import { Array, Effect, type Option, Ref, Struct } from "effect";
import { ReindexAssetsInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexAssetsInMeilisearch";
import { implementJob } from "#lib/jobs/index";
import {
  DocumentSummaryScheduler,
  type ScheduleDocumentSummaryOptions,
} from "#services/documentSummaryScheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import {
  isVectorEmbeddingError,
  loadAssetDocumentsPage,
  loadLiveAssetDocumentIds,
} from "./assetDocuments";
import { loadAssetPartDocumentsPage, loadLiveAssetPartDocumentIds } from "./assetPartDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexAssetsInMeilisearch = implementJob(ReindexAssetsInMeilisearchDefinition, {
  run: Effect.fn("ReindexAssetsInMeilisearchJob.run")(function* (_payload, _mutationId) {
    const searchSync = yield* SearchSyncScheduler;
    const summaries = yield* DocumentSummaryScheduler;

    const underived = yield* Ref.make<ReadonlyArray<string>>(Array.empty());
    const unsummarized = yield* Ref.make(Array.empty<ScheduleDocumentSummaryOptions>());

    yield* rebuildMeilisearchIndex({
      indexName: "assets",
      loadLiveDocumentIds: loadLiveAssetDocumentIds,
      loadPage: (cursor: Option.Option<string>) =>
        loadAssetDocumentsPage(cursor).pipe(
          Effect.tap((page) => Ref.update(underived, Array.appendAll(page.underived))),
          Effect.tap((page) => Ref.update(unsummarized, Array.appendAll(page.unsummarized))),
        ),
      pageWriteFallback: {
        degrade: (document) => Struct.omit(document, "thumbnailUrl"),
        when: isVectorEmbeddingError,
      },
      selectIndex: ({ assets }) => assets,
    });
    yield* rebuildMeilisearchIndex({
      indexName: "assetParts",
      loadLiveDocumentIds: loadLiveAssetPartDocumentIds,
      loadPage: loadAssetPartDocumentsPage,
      selectIndex: ({ assetParts }) => assetParts,
    });

    const pending = yield* Ref.get(underived);
    yield* Effect.logInfo("Scheduling asset derivation after the assets reindex", {
      count: pending.length,
    });
    yield* Effect.forEach(pending, (fileUploadId) => searchSync.scheduleAssetSync(fileUploadId), {
      discard: true,
    });

    const summariesDue = yield* Ref.get(unsummarized);
    yield* Effect.logInfo("Scheduling document summaries after the assets reindex", {
      count: summariesDue.length,
    });
    yield* Effect.forEach(summariesDue, (options) => summaries.scheduleSummary(options), {
      discard: true,
    });
  }),
});
