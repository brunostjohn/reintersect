import { Effect } from "effect";
import { ReindexPostsInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexPostsInMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { loadLivePostDocumentIds, loadPostDocumentsPage } from "./postDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexPostsInMeilisearch = implementJob(ReindexPostsInMeilisearchDefinition, {
  run: Effect.fn("ReindexPostsInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "posts",
      loadLiveDocumentIds: loadLivePostDocumentIds,
      loadPage: loadPostDocumentsPage,
      selectIndex: ({ posts }) => posts,
    });
  }),
});
