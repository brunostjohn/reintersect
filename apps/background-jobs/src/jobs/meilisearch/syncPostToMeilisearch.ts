import { MeilisearchService } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { loadPostDocument } from "./postDocuments";

export const syncPostToMeilisearch = Effect.fn("SyncPostToMeilisearchJob.run")(function* ({
  postId,
}: {
  postId: string;
}) {
  const meilisearch = yield* MeilisearchService;

  const postDocument = yield* loadPostDocument(postId);

  yield* Option.match(postDocument, {
    onNone: () =>
      Effect.gen(function* () {
        const postTask = yield* meilisearch.posts.deleteDocument(postId);
        yield* meilisearch.waitForTask(postTask.taskUid);
        const commentsTask = yield* meilisearch.comments.deleteDocuments({
          filter: `postId = "${postId}"`,
        });
        yield* meilisearch.waitForTask(commentsTask.taskUid);
        const decisionsTask = yield* meilisearch.decisions.deleteDocuments({
          filter: `postId = "${postId}"`,
        });
        yield* meilisearch.waitForTask(decisionsTask.taskUid);
        const assetsTask = yield* meilisearch.assets.deleteDocuments({
          filter: `postId = "${postId}"`,
        });
        yield* meilisearch.waitForTask(assetsTask.taskUid);
      }),
    onSome: (document) =>
      Effect.gen(function* () {
        const postTask = yield* meilisearch.posts.addDocument(document);
        yield* meilisearch.waitForTask(postTask.taskUid);
      }),
  });
});

export const SyncPostToMeilisearch = createJob({
  id: "sync-post-to-meilisearch",
  payload: Schema.Struct({ postId: Schema.String }),
  run: syncPostToMeilisearch,
  concurrency: 1,
});
