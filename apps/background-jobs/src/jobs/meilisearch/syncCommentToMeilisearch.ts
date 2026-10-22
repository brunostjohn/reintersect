import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import {
  SYNC_COMMENT_JOB_ID,
  SyncCommentToMeilisearchDefinition,
} from "#jobDefinitions/meilisearch/syncCommentToMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { memoryExtrasOn } from "#memory/extrasFlag";
import { loadCommentDocument, loadLiveCommentDocumentIds } from "./commentDocuments";
import { loadReplyMessageDocument, replyMessageDocumentId } from "./postMessageDocuments";

const deleteReplyAgentMessage = Effect.fn("SyncCommentToMeilisearchJob.deleteAgentMessage")(
  function* (commentId: string) {
    const meilisearch = yield* MeilisearchService;

    const task = yield* meilisearch.agentMessages.deleteDocument(replyMessageDocumentId(commentId));
    yield* meilisearch.waitForTask(task.taskUid);
  },
);

interface SyncReplyAgentMessageOptions {
  readonly commentId: string;
  readonly orgId: string;
}

const syncReplyAgentMessage = Effect.fn("SyncCommentToMeilisearchJob.agentMessage")(function* ({
  commentId,
  orgId,
}: SyncReplyAgentMessageOptions) {
  const meilisearch = yield* MeilisearchService;

  const enabled = yield* memoryExtrasOn({
    job: SYNC_COMMENT_JOB_ID,
    organizationId: orgId,
  });

  if (!enabled) return;

  const document = yield* loadReplyMessageDocument(commentId);
  const task = yield* Option.match(document, {
    onNone: () => meilisearch.agentMessages.deleteDocument(replyMessageDocumentId(commentId)),
    onSome: (value) => meilisearch.agentMessages.addDocument(value),
  });
  yield* meilisearch.waitForTask(task.taskUid);
});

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
        yield* deleteReplyAgentMessage(commentId);
      }),
    onSome: (comment) =>
      Effect.gen(function* () {
        const addTask = yield* meilisearch.comments.addDocument(comment);
        yield* meilisearch.waitForTask(addTask.taskUid);
        yield* syncReplyAgentMessage({ commentId, orgId: comment.orgId });

        const liveCommentIds = yield* loadLiveCommentDocumentIds([commentId]);
        if (Array.contains(liveCommentIds, commentId)) return;

        const deleteTask = yield* meilisearch.comments.deleteDocument(commentId);
        yield* meilisearch.waitForTask(deleteTask.taskUid);
        yield* deleteReplyAgentMessage(commentId);
      }),
  });
});

export const SyncCommentToMeilisearch = implementJob(SyncCommentToMeilisearchDefinition, {
  run: syncCommentToMeilisearch,
});
