import { MeilisearchService } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { SyncPostDecisionToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncPostDecisionToMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { loadPostDecisionDocument } from "./decisionDocuments";
import { filterEquals, filterExcludingIds } from "./filters";

export const syncPostDecisionToMeilisearch = Effect.fn("SyncPostDecisionToMeilisearchJob.run")(
  function* ({ postId }: { postId: string }) {
    const meilisearch = yield* MeilisearchService;

    const document = yield* loadPostDecisionDocument(postId);

    yield* Option.match(document, {
      onNone: () => Effect.void,
      onSome: (decision) =>
        meilisearch.decisions
          .addDocument(decision)
          .pipe(Effect.flatMap(({ taskUid }) => meilisearch.waitForTask(taskUid))),
    });

    const deleteTask = yield* meilisearch.decisions.deleteDocuments({
      filter: filterExcludingIds(
        filterEquals("postId", postId),
        Option.toArray(Option.map(document, ({ id }) => id)),
      ),
    });
    yield* meilisearch.waitForTask(deleteTask.taskUid);
  },
);

export const SyncPostDecisionToMeilisearch = implementJob(SyncPostDecisionToMeilisearchDefinition, {
  run: syncPostDecisionToMeilisearch,
});
