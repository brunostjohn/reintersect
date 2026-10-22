import { Effect } from "effect";
import { ReindexEntitiesInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexEntitiesInMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { loadEntityDocumentsPage, loadLiveEntityDocumentIds } from "./entityDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexEntitiesInMeilisearch = implementJob(ReindexEntitiesInMeilisearchDefinition, {
  run: Effect.fn("ReindexEntitiesInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "entities",
      loadLiveDocumentIds: loadLiveEntityDocumentIds,
      loadPage: loadEntityDocumentsPage,
      selectIndex: ({ entities }) => entities,
    });
  }),
});
