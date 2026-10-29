import { Effect } from "effect";
import { ReindexStoriesInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexStoriesInMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";
import { loadLiveStoryDocumentIds, loadStoryDocumentsPage } from "./storyDocuments";

export const ReindexStoriesInMeilisearch = implementJob(ReindexStoriesInMeilisearchDefinition, {
  run: Effect.fn("ReindexStoriesInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "stories",
      loadLiveDocumentIds: loadLiveStoryDocumentIds,
      loadPage: loadStoryDocumentsPage,
      selectIndex: ({ stories }) => stories,
    });
  }),
});
