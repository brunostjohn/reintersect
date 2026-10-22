import { Effect } from "effect";
import { ReindexMembersInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexMembersInMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { loadLiveMemberDocumentIds, loadMemberDocumentsPage } from "./memberDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexMembersInMeilisearch = implementJob(ReindexMembersInMeilisearchDefinition, {
  run: Effect.fn("ReindexMembersInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "members",
      loadLiveDocumentIds: loadLiveMemberDocumentIds,
      loadPage: loadMemberDocumentsPage,
      selectIndex: ({ members }) => members,
    });
  }),
});
