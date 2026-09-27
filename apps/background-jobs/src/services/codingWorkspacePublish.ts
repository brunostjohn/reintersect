import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { isTransformableFile } from "@reintersect/effect/imageVariants";
import { AnalyticsService, CurrentUser, S3Service } from "@reintersect/effect/services";
import { Effect, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError, CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { CodingWorkspace } from "#services/codingWorkspace";
import { environmentFailure } from "#services/codingWorkspaceHelpers";
import { regularFileSize } from "#services/codingWorkspacePaths";
import { publishedFileNames, publishedMimeType } from "#services/codingWorkspacePublishNames";
import { publishedFilesAnalytics, schedulePublishedFileJobs } from "#services/publishedFileJobs";

export const MAX_PUBLISHED_FILE_BYTES = 250 * 1024 * 1024;

export const publishSandboxFiles = Effect.fn("codingWorkspace.publishSandboxFiles")(function* (
  paths: ReadonlyArray<string>,
) {
  const workspace = yield* CodingWorkspace;
  const db = yield* PrismaService;
  const s3 = yield* S3Service;
  const analytics = yield* AnalyticsService;
  const currentUser = yield* CurrentUser;
  const context = yield* CodingConversationContext;

  if (context.assistantMessageId === undefined) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "Files can't be published before the reply they belong to exists.",
    });
  }
  const assistantMessageId = yield* Ref.get(context.assistantMessageId);
  const requestedFileNames = publishedFileNames(paths);
  const existing = yield* db.memberAgentConversationAttachment.findMany({
    where: { assistantMessageId },
    select: { id: true },
  });
  const prepared = yield* Effect.forEach(paths, (path, position) =>
    Effect.gen(function* () {
      const located = yield* workspace.filePath({ path });
      const byteSize = yield* regularFileSize(located);
      return {
        id: createId(),
        located,
        byteSize,
        fileName: requestedFileNames[position] ?? "file",
        mimeType: publishedMimeType(path),
      };
    }),
  );
  const totalBytes = prepared.reduce((total, file) => total + file.byteSize, 0);
  if (totalBytes > MAX_PUBLISHED_FILE_BYTES) {
    return yield* new CodingActionableError({
      code: "OUTPUT_LIMIT_EXCEEDED",
      message: "Published files can total at most 250 MB.",
      suggestedRecovery: "Publish a smaller result or fewer files.",
    });
  }

  const contents = yield* Effect.forEach(prepared, (file) =>
    Effect.gen(function* () {
      const bytes = yield* file.located.sandbox
        .readBinaryFile({ path: file.located.absolute })
        .pipe(
          Effect.catchTag("VercelSandboxFileNotFoundError", () =>
            Effect.fail(
              new CodingActionableError({
                code: "STALE_FILE",
                path: file.located.display,
                message: "An output file disappeared while it was being published.",
                suggestedRecovery: "Recreate the file, then publish it again.",
              }),
            ),
          ),
          environmentFailure("read an output file", "Wait a moment and publish the files again."),
        );
      if (bytes.byteLength !== file.byteSize) {
        return yield* new CodingActionableError({
          code: "STALE_FILE",
          path: file.located.display,
          message: "An output file changed while it was being published.",
          suggestedRecovery: "Wait for the writer to finish and publish the completed file.",
        });
      }
      return { ...file, bytes };
    }),
  );
  const uploaded = yield* Effect.forEach(
    contents,
    (file) => {
      const key = `${currentUser.orgId}/${context.conversationId}/${assistantMessageId}/${file.id}-${file.fileName}`;
      return s3
        .uploadAgentAttachment({
          key,
          file: file.bytes,
          contentLength: file.bytes.byteLength,
          contentType: file.mimeType,
        })
        .pipe(
          environmentFailure("upload an output file", "Publish the files again in a moment."),
          Effect.as({ ...file, key }),
        );
    },
    { concurrency: 3 },
  );

  yield* db
    .$transaction(
      Effect.forEach(
        uploaded,
        (file, position) =>
          Effect.gen(function* () {
            yield* db.fileUpload.create({
              data: {
                id: file.id,
                memberId: currentUser.memberId,
                fileName: file.fileName,
                mimeType: file.mimeType,
                fileSize: file.bytes.byteLength,
                locationId: assistantMessageId,
                bucket: s3.agentAttachmentsBucket,
                objectUrl: file.key,
                status: "Uploaded",
                agentAttachmentSource: "Agent",
                transformStatus: isTransformableFile(file) ? "Pending" : null,
              },
            });
            yield* db.memberAgentConversationAttachment.create({
              data: {
                fileUploadId: file.id,
                assistantMessageId,
                position: existing.length + position,
              },
            });
          }),
        { discard: true },
      ),
    )
    .pipe(
      Effect.onError(() =>
        Effect.forEach(uploaded, (file) => s3.deleteAgentAttachment(file.key).pipe(Effect.ignore), {
          discard: true,
        }),
      ),
    );

  yield* schedulePublishedFileJobs(uploaded);

  yield* analytics
    .sessionFromCtx(currentUser)
    .capture("agent_files_published", {
      conversation_id: context.conversationId,
      assistant_message_id: assistantMessageId,
      ...publishedFilesAnalytics(prepared),
    })
    .pipe(Effect.ignore);

  return {
    files: prepared.map((file) => ({
      attachmentId: file.id,
      fileName: file.fileName,
      mimeType: file.mimeType,
      fileSize: file.byteSize,
    })),
  };
});
