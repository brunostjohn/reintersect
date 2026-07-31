import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { loadLiveMemberDocumentIds, loadMemberDocumentsPage } from "./memberDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexMembersInMeilisearch = createJob({
  id: "reindex-members-in-meilisearch",
  payload: Schema.Struct({}),
  run: Effect.fn("ReindexMembersInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "members",
      loadLiveDocumentIds: loadLiveMemberDocumentIds,
      loadPage: loadMemberDocumentsPage,
      selectIndex: ({ members }) => members,
    });
  }),
  concurrency: 1,
});
