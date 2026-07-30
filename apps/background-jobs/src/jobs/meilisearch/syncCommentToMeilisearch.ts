import { MeilisearchService } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { loadCommentDocument } from "./commentDocuments";

export const syncCommentToMeilisearch = Effect.fn("SyncCommentToMeilisearchJob.run")(function* ({
  commentId,
}: {
  commentId: string;
}) {
  const meilisearch = yield* MeilisearchService;

  const document = yield* loadCommentDocument(commentId);
  const task = yield* Option.match(document, {
    onNone: () => meilisearch.comments.deleteDocument(commentId),
    onSome: meilisearch.comments.addDocument,
  });
  yield* meilisearch.waitForTask(task.taskUid);
});

export const SyncCommentToMeilisearch = createJob({
  id: "sync-comment-to-meilisearch",
  payload: Schema.Struct({ commentId: Schema.String }),
  run: syncCommentToMeilisearch,
  concurrency: 1,
});
