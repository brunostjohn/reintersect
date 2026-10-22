import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect } from "effect";
import { RemoveCommentSubtreeArtifactsDefinition } from "#jobDefinitions/removeCommentSubtreeArtifacts";
import { implementJob } from "#lib/jobs/index";
import { deleteNotificationsByDeleteKeyForAllMembers } from "#lib/notifications/cleanup";
import { NotificationKeys } from "#notifications/utils";

interface RemoveCommentSubtreeOptions {
  readonly commentIds: ReadonlyArray<string>;
}

export const removeCommentSubtreeArtifacts = Effect.fn("RemoveCommentSubtreeArtifactsJob.run")(
  function* ({ commentIds }: RemoveCommentSubtreeOptions) {
    const meilisearch = yield* MeilisearchService;

    if (Array.isEmptyReadonlyArray(commentIds)) return;

    yield* deleteNotificationsByDeleteKeyForAllMembers(
      Array.map(commentIds, NotificationKeys.reply),
    );

    const task = yield* meilisearch.comments.deleteDocuments(Array.fromIterable(commentIds));
    yield* meilisearch.waitForTask(task.taskUid);
  },
);

export const RemoveCommentSubtreeArtifacts = implementJob(RemoveCommentSubtreeArtifactsDefinition, {
  run: removeCommentSubtreeArtifacts,
});
