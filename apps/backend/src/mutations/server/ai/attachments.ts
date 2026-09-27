import type { ZeroMutationCtxLike } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import {
  MAX_MESSAGE_ATTACHMENT_BYTES,
  messageAttachmentAnalytics,
  upsertMessageAttachments,
} from "@reintersect/zero/mutations";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { scheduleAssetSync } from "#meilisearchSync";
import { finalizedAttachmentKey, unfinishedAttachmentKey } from "#services/agentAttachmentTypes";
import { isVideoUpload, scheduleVideoIngest } from "#videoIngest";

export interface FinalizedAttachmentsOptions {
  readonly attachmentIds: readonly string[];
  readonly conversationId: string;
  readonly orgId: string;
  readonly ownerId: string;
  readonly userMessageId: string;
}

export const finalizedAttachments = Effect.fn("ai.finalizedAttachments")(function* ({
  attachmentIds,
  conversationId,
  orgId,
  ownerId,
  userMessageId,
}: FinalizedAttachmentsOptions) {
  const tx = yield* TransactionService;
  const db = yield* PrismaService;
  const s3 = yield* S3Service;

  yield* Effect.annotateCurrentSpan({
    "gen_ai.conversation.id": conversationId,
    "gen_ai.user_message.id": userMessageId,
    "attachment.count": attachmentIds.length,
  });

  if (attachmentIds.length === 0) return [];

  const files = yield* tx.run(
    builder.fileUpload.where("id", "IN", attachmentIds).related("agentConversationAttachment"),
  );
  const byId = HashMap.fromIterable(Array.map(files, (file) => [file.id, file] as const));
  const ordered = Array.filterMap(attachmentIds, (id) => HashMap.get(byId, id));
  const valid =
    ordered.length === attachmentIds.length &&
    HashSet.size(HashSet.fromIterable(attachmentIds)) === attachmentIds.length &&
    Array.every(ordered, (file) => {
      const keyOptions = {
        orgId,
        conversationId,
        userMessageId,
        fileUploadId: file.id,
        fileName: file.fileName,
      };

      return (
        file.memberId === ownerId &&
        file.uploadLocation === null &&
        file.agentAttachmentSource !== null &&
        file.locationId === userMessageId &&
        file.bucket === s3.agentAttachmentsBucket &&
        file.status === "Uploaded" &&
        Option.fromNullable(file.agentConversationAttachment).pipe(
          Option.match({
            onNone: () => true,
            onSome: (attachment) => attachment.userMessageId === userMessageId,
          }),
        ) &&
        (file.objectUrl === unfinishedAttachmentKey(keyOptions) ||
          file.objectUrl === finalizedAttachmentKey(keyOptions))
      );
    }) &&
    Array.reduce(ordered, 0, (total, file) => total + file.fileSize) <=
      MAX_MESSAGE_ATTACHMENT_BYTES;

  if (!valid) {
    return yield* new NotAllowedException({
      message: "One or more attachments are not finalized for this message.",
    });
  }

  return yield* Effect.forEach(ordered, (file) => {
    const destinationKey = finalizedAttachmentKey({
      orgId,
      conversationId,
      userMessageId,
      fileUploadId: file.id,
      fileName: file.fileName,
    });
    if (file.objectUrl === destinationKey) return Effect.succeed(file);

    return Effect.gen(function* () {
      yield* s3.copyAgentAttachment({ sourceKey: file.objectUrl, destinationKey }).pipe(
        Effect.catchTag(
          "S3Error",
          () =>
            new NotAllowedException({
              message: "One or more attachments could not be prepared. Please try again.",
            }),
        ),
      );

      const destination = yield* s3.headAgentAttachment(destinationKey).pipe(
        Effect.catchTag(
          "S3Error",
          () =>
            new NotAllowedException({
              message: "One or more attachments could not be prepared. Please try again.",
            }),
        ),
      );

      if (
        destination.contentLength !== file.fileSize ||
        destination.contentType !== file.mimeType
      ) {
        yield* s3.deleteAgentAttachment(destinationKey).pipe(Effect.ignore);
        return yield* new NotAllowedException({
          message: "One or more attachments could not be verified.",
        });
      }

      yield* tx.mutate.fileUpload.update({ id: file.id, objectUrl: destinationKey });
      yield* defer(
        db.fileUpload.findUnique({ where: { id: file.id }, select: { objectUrl: true } }).pipe(
          Effect.flatMap((persisted) =>
            persisted?.objectUrl === destinationKey
              ? s3.deleteAgentAttachment(file.objectUrl)
              : Effect.void,
          ),
          Effect.ignore,
        ),
      );

      return { ...file, objectUrl: destinationKey };
    });
  });
});

interface CommitMessageAttachmentsOptions {
  readonly conversationId: string;
  readonly userMessageId: string;
  readonly attachmentIds: readonly string[];
  readonly ownerId: string;
  readonly now: number;
  readonly ctx: ZeroMutationCtxLike;
}

export const commitMessageAttachments = Effect.fn("ai.commitMessageAttachments")(function* ({
  conversationId,
  userMessageId,
  attachmentIds,
  ownerId,
  now,
  ctx,
}: CommitMessageAttachmentsOptions) {
  const analytics = yield* AnalyticsService;

  if (attachmentIds.length === 0) return;

  const files = yield* finalizedAttachments({
    attachmentIds,
    conversationId,
    orgId: ctx.orgId,
    ownerId,
    userMessageId,
  });

  yield* upsertMessageAttachments({ userMessageId, attachmentIds, now });

  yield* defer(
    analytics
      .sessionFromCtx(ctx)
      .capture(
        "agent_message_sent_with_attachments",
        messageAttachmentAnalytics({ files, conversationId, userMessageId }),
      ),
    ...Array.map(attachmentIds, scheduleAssetSync),
    ...pipe(
      files,
      Array.filter((file) => isVideoUpload(file.mimeType)),
      Array.map((file) => scheduleVideoIngest(file.id)),
    ),
  );
});
