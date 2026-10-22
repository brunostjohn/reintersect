import { Effect } from "effect";
import { ReindexCommentsInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexCommentsInMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { loadCommentDocumentsPage, loadLiveCommentDocumentIds } from "./commentDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexCommentsInMeilisearch = implementJob(ReindexCommentsInMeilisearchDefinition, {
  run: Effect.fn("ReindexCommentsInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "comments",
      loadLiveDocumentIds: loadLiveCommentDocumentIds,
      loadPage: loadCommentDocumentsPage,
      selectIndex: ({ comments }) => comments,
    });
  }),
});
