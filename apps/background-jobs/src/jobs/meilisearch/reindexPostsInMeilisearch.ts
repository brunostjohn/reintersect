import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { loadLivePostDocumentIds, loadPostDocumentsPage } from "./postDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexPostsInMeilisearch = createJob({
  id: "reindex-posts-in-meilisearch",
  payload: Schema.Struct({}),
  run: Effect.fn("ReindexPostsInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "posts",
      loadLiveDocumentIds: loadLivePostDocumentIds,
      loadPage: loadPostDocumentsPage,
      selectIndex: ({ posts }) => posts,
    });
  }),
  concurrency: 1,
});
