import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { loadCommentDocument, loadLiveCommentDocumentIds } from "./commentDocuments";

export const syncCommentToMeilisearch = Effect.fn("SyncCommentToMeilisearchJob.run")(function* ({
  commentId,
}: {
  commentId: string;
}) {
  const meilisearch = yield* MeilisearchService;

  const document = yield* loadCommentDocument(commentId);
  yield* Option.match(document, {
    onNone: () =>
      Effect.gen(function* () {
        const task = yield* meilisearch.comments.deleteDocument(commentId);
        yield* meilisearch.waitForTask(task.taskUid);
      }),
    onSome: (comment) =>
      Effect.gen(function* () {
        const addTask = yield* meilisearch.comments.addDocument(comment);
        yield* meilisearch.waitForTask(addTask.taskUid);

        const liveCommentIds = yield* loadLiveCommentDocumentIds([commentId]);
        if (Array.contains(liveCommentIds, commentId)) return;

        const deleteTask = yield* meilisearch.comments.deleteDocument(commentId);
        yield* meilisearch.waitForTask(deleteTask.taskUid);
      }),
  });
});

export const SyncCommentToMeilisearch = createJob({
  id: "sync-comment-to-meilisearch",
  payload: Schema.Struct({ commentId: Schema.String }),
  run: syncCommentToMeilisearch,
  concurrency: 1,
});
