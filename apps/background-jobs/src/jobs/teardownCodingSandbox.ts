import { PrismaService } from "@reintersect/database";
import { MeilisearchService, S3Service } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect } from "effect";
import { TeardownCodingSandboxDefinition } from "#jobDefinitions/teardownCodingSandbox";
import { filterEquals } from "#jobs/meilisearch/filters";
import { implementJob } from "#lib/jobs/index";
import { teardownCodingSandbox } from "#services/codingSandboxTeardown";
import { deleteAssetDerivative, deleteAssetVariants } from "./deletedFileCleanup";

const deleteConversationAttachments = Effect.fn("jobs.deleteConversationAttachments")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;
  const meilisearch = yield* MeilisearchService;
  const s3 = yield* S3Service;

  const attachments = yield* db.memberAgentConversationAttachment.findMany({
    where: {
      OR: [{ userMessage: { conversationId } }, { assistantMessage: { conversationId } }],
    },
    select: {
      fileUpload: {
        select: {
          fileName: true,
          id: true,
          member: { select: { organizationId: true } },
          mimeType: true,
          objectUrl: true,
          status: true,
        },
      },
    },
  });
  const files = Array.filter(
    attachments,
    ({ fileUpload }) => fileUpload.status !== "Deleted" && fileUpload.status !== "Pruned",
  ).map(({ fileUpload }) => fileUpload);

  yield* Effect.forEach(files, ({ objectUrl }) => s3.deleteAgentAttachment(objectUrl), {
    concurrency: 5,
    discard: true,
  });
  yield* db.fileUpload
    .updateMany({
      where: { id: { in: files.map(({ id }) => id) } },
      data: { status: "Deleted" },
    })
    .pipe(Effect.when(() => files.length > 0));
  yield* Effect.forEach(
    files,
    ({ fileName, id, member, mimeType }) =>
      deleteAssetDerivative(id).pipe(
        logAndIgnoreFailure({
          label: "Failed to delete a conversation attachment derivative",
          context: { conversationId, fileId: id },
        }),
        Effect.zipRight(
          deleteAssetVariants({
            fileUploadId: id,
            fileName,
            mimeType,
            orgId: member.organizationId,
          }),
        ),
      ),
    { concurrency: 5, discard: true },
  );

  const assetsTask = yield* meilisearch.assets.deleteDocuments({
    filter: filterEquals("conversationId", conversationId),
  });
  yield* meilisearch.waitForTask(assetsTask.taskUid);
  const assetPartsTask = yield* meilisearch.assetParts.deleteDocuments({
    filter: filterEquals("conversationId", conversationId),
  });
  yield* meilisearch.waitForTask(assetPartsTask.taskUid);
});

export const TeardownCodingSandbox = implementJob(TeardownCodingSandboxDefinition, {
  run: Effect.fn("jobs.teardownCodingSandbox")(function* ({ conversationId }) {
    yield* teardownCodingSandbox(conversationId);
    yield* deleteConversationAttachments(conversationId);
  }),
});
