import { MeilisearchService } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import {
  SYNC_POST_JOB_ID,
  SyncPostToMeilisearchDefinition,
} from "#jobDefinitions/meilisearch/syncPostToMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { memoryExtrasOn } from "#memory/extrasFlag";
import { filterEquals } from "./filters";
import { loadPostDocument } from "./postDocuments";
import { loadPostMessageDocument, postMessageDocumentId } from "./postMessageDocuments";

interface SyncPostAgentMessageOptions {
  readonly orgId: string;
  readonly postId: string;
}

const syncPostAgentMessage = Effect.fn("SyncPostToMeilisearchJob.agentMessage")(function* ({
  orgId,
  postId,
}: SyncPostAgentMessageOptions) {
  const meilisearch = yield* MeilisearchService;

  const enabled = yield* memoryExtrasOn({
    job: SYNC_POST_JOB_ID,
    organizationId: orgId,
  });

  if (!enabled) return;

  const document = yield* loadPostMessageDocument(postId);
  const task = yield* Option.match(document, {
    onNone: () => meilisearch.agentMessages.deleteDocument(postMessageDocumentId(postId)),
    onSome: (value) => meilisearch.agentMessages.addDocument(value),
  });
  yield* meilisearch.waitForTask(task.taskUid);
});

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
        const assetPartsTask = yield* meilisearch.assetParts.deleteDocuments({
          filter: `postId = "${postId}"`,
        });
        yield* meilisearch.waitForTask(assetPartsTask.taskUid);
        const agentMessagesTask = yield* meilisearch.agentMessages.deleteDocuments({
          filter: filterEquals("conversationId", postId),
        });
        yield* meilisearch.waitForTask(agentMessagesTask.taskUid);
        const callsTask = yield* meilisearch.calls.deleteDocuments({
          filter: filterEquals("postId", postId),
        });
        yield* meilisearch.waitForTask(callsTask.taskUid);
      }),
    onSome: (document) =>
      Effect.gen(function* () {
        const postTask = yield* meilisearch.posts.addDocument(document);
        yield* meilisearch.waitForTask(postTask.taskUid);
        yield* syncPostAgentMessage({ orgId: document.orgId, postId });
      }),
  });
});

export const SyncPostToMeilisearch = implementJob(SyncPostToMeilisearchDefinition, {
  run: syncPostToMeilisearch,
});
