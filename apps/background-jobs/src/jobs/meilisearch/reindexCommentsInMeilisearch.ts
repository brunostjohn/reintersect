import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { loadCommentDocumentsPage, loadLiveCommentDocumentIds } from "./commentDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexCommentsInMeilisearch = createJob({
  id: "reindex-comments-in-meilisearch",
  payload: Schema.Struct({}),
  run: Effect.fn("ReindexCommentsInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "comments",
      loadLiveDocumentIds: loadLiveCommentDocumentIds,
      loadPage: loadCommentDocumentsPage,
      selectIndex: ({ comments }) => comments,
    });
  }),
  concurrency: 1,
});
