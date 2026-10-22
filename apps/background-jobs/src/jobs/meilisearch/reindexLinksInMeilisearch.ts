import { Array, Effect, HashSet, Struct } from "effect";
import { ReindexLinksInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexLinksInMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { scheduleDueWebPageSummaries } from "#webPages/scheduleDueWebPageSummaries";
import { isVectorEmbeddingError } from "./assetDocuments";
import { loadLinkDocumentsPage, loadLiveLinkDocumentIds } from "./linkDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexLinksInMeilisearch = implementJob(ReindexLinksInMeilisearchDefinition, {
  run: Effect.fn("ReindexLinksInMeilisearchJob.run")(function* (_payload, _mutationId) {
    const liveIds = yield* Effect.cached(loadLiveLinkDocumentIds());

    yield* rebuildMeilisearchIndex({
      indexName: "links",
      loadLiveDocumentIds: (documentIds) =>
        Effect.map(liveIds, (live) => Array.filter(documentIds, (id) => HashSet.has(live, id))),
      loadPage: loadLinkDocumentsPage,
      pageWriteFallback: {
        degrade: (document) => Struct.omit(document, "thumbnailUrl"),
        when: isVectorEmbeddingError,
      },
      selectIndex: ({ links }) => links,
    });
    yield* scheduleDueWebPageSummaries;
  }),
});
