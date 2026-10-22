import { Effect } from "effect";
import { ReindexAppObjectsInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexAppObjectsInMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { loadAppObjectDocumentsPage, loadLiveAppObjectDocumentIds } from "./appObjectDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexAppObjectsInMeilisearch = implementJob(
  ReindexAppObjectsInMeilisearchDefinition,
  {
    run: Effect.fn("ReindexAppObjectsInMeilisearchJob.run")(function* (_payload, _mutationId) {
      yield* rebuildMeilisearchIndex({
        indexName: "appObjects",
        loadLiveDocumentIds: loadLiveAppObjectDocumentIds,
        loadPage: loadAppObjectDocumentsPage,
        selectIndex: ({ appObjects }) => appObjects,
      });
    }),
  },
);
