import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect } from "effect";
import { SyncConversationAssetsToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncConversationAssetsToMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { SearchSyncScheduler } from "#services/searchSync";
import { loadLiveAssetDocumentIds } from "./assetDocuments";
import { filterEquals, filterExcludingIds, filterExcludingValues } from "./filters";

export const syncConversationAssetsToMeilisearch = Effect.fn(
  "SyncConversationAssetsToMeilisearchJob.run",
)(function* ({ conversationId }: { conversationId: string }) {
  const db = yield* PrismaService;
  const meilisearch = yield* MeilisearchService;
  const searchSync = yield* SearchSyncScheduler;

  const attachments = yield* db.memberAgentConversationAttachment.findMany({
    where: {
      OR: [{ userMessage: { conversationId } }, { assistantMessage: { conversationId } }],
    },
    select: { fileUploadId: true },
  });
  const liveIds = yield* loadLiveAssetDocumentIds(
    Array.map(attachments, ({ fileUploadId }) => fileUploadId),
  );

  yield* Effect.forEach(liveIds, (fileUploadId) => searchSync.scheduleAssetSync(fileUploadId), {
    discard: true,
  });

  const deleteTask = yield* meilisearch.assets.deleteDocuments({
    filter: filterExcludingIds(filterEquals("conversationId", conversationId), liveIds),
  });
  yield* meilisearch.waitForTask(deleteTask.taskUid);
  const deletePartsTask = yield* meilisearch.assetParts.deleteDocuments({
    filter: filterExcludingValues({
      field: "fileUploadId",
      parentFilter: filterEquals("conversationId", conversationId),
      values: liveIds,
    }),
  });
  yield* meilisearch.waitForTask(deletePartsTask.taskUid);
});

export const SyncConversationAssetsToMeilisearch = implementJob(
  SyncConversationAssetsToMeilisearchDefinition,
  { run: syncConversationAssetsToMeilisearch },
);
