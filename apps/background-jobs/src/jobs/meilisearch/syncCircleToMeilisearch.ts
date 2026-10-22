import { MeilisearchService } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { SyncCircleToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncCircleToMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { loadCircleDocument } from "./circleDocuments";

export const syncCircleToMeilisearch = Effect.fn("SyncCircleToMeilisearchJob.run")(function* ({
  teamId,
}: {
  teamId: string;
}) {
  const meilisearch = yield* MeilisearchService;

  const circleDocument = yield* loadCircleDocument(teamId);

  yield* Option.match(circleDocument, {
    onNone: () =>
      Effect.gen(function* () {
        const circleTask = yield* meilisearch.circles.deleteDocument(teamId);
        yield* meilisearch.waitForTask(circleTask.taskUid);
        const postsTask = yield* meilisearch.posts.deleteDocuments({
          filter: `teamId = "${teamId}"`,
        });
        yield* meilisearch.waitForTask(postsTask.taskUid);
        const commentsTask = yield* meilisearch.comments.deleteDocuments({
          filter: `teamId = "${teamId}"`,
        });
        yield* meilisearch.waitForTask(commentsTask.taskUid);
        const decisionsTask = yield* meilisearch.decisions.deleteDocuments({
          filter: `teamId = "${teamId}"`,
        });
        yield* meilisearch.waitForTask(decisionsTask.taskUid);
        const memoriesTask = yield* meilisearch.memories.deleteDocuments({
          filter: `teamId = "${teamId}"`,
        });
        yield* meilisearch.waitForTask(memoriesTask.taskUid);
        const assetsTask = yield* meilisearch.assets.deleteDocuments({
          filter: `teamId = "${teamId}"`,
        });
        yield* meilisearch.waitForTask(assetsTask.taskUid);
        const assetPartsTask = yield* meilisearch.assetParts.deleteDocuments({
          filter: `teamId = "${teamId}"`,
        });
        yield* meilisearch.waitForTask(assetPartsTask.taskUid);
        const importedMessagesTask = yield* meilisearch.importedMessages.deleteDocuments({
          filter: `teamId = "${teamId}"`,
        });
        yield* meilisearch.waitForTask(importedMessagesTask.taskUid);
      }),
    onSome: (document) =>
      Effect.gen(function* () {
        const circleTask = yield* meilisearch.circles.addDocument(document);
        yield* meilisearch.waitForTask(circleTask.taskUid);
      }),
  });
});

export const SyncCircleToMeilisearch = implementJob(SyncCircleToMeilisearchDefinition, {
  run: syncCircleToMeilisearch,
});
