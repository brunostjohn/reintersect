import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { Array, Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { teardownCodingSandbox } from "#services/codingSandboxTeardown";

const deleteConversationAttachments = Effect.fn("jobs.deleteConversationAttachments")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;
  const attachments = yield* db.memberAgentConversationAttachment.findMany({
    where: {
      OR: [{ userMessage: { conversationId } }, { assistantMessage: { conversationId } }],
    },
    select: { fileUpload: { select: { id: true, objectUrl: true, status: true } } },
  });
  const files = Array.filter(
    attachments,
    ({ fileUpload }) => fileUpload.status !== "Deleted" && fileUpload.status !== "Pruned",
  ).map(({ fileUpload }) => fileUpload);

  yield* Effect.forEach(files, ({ objectUrl }) => s3.deleteAgentAttachment(objectUrl), {
    concurrency: 5,
    discard: true,
  });
  if (files.length === 0) return;

  yield* db.fileUpload.updateMany({
    where: { id: { in: files.map(({ id }) => id) } },
    data: { status: "Deleted" },
  });
});

export const TeardownCodingSandbox = createJob({
  id: "teardown-coding-sandbox",
  payload: Schema.Struct({ conversationId: Schema.String }),
  run: Effect.fn("jobs.teardownCodingSandbox")(function* ({ conversationId }) {
    yield* teardownCodingSandbox(conversationId);
    yield* deleteConversationAttachments(conversationId);
  }),
});
