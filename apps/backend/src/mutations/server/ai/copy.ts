import { createId } from "@paralleldrive/cuid2";
import { createUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { isRasterImageMimeType } from "@reintersect/effect/imageVariants";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { accessibleAgentConversationById } from "@reintersect/zero/helpers";
import {
  aiCopyClientMutators,
  CopyConversationArgsSchema,
  MAX_COPY_EVENTS,
  settledCopiedAssistantMessage,
} from "@reintersect/zero/mutations";
import { Array, Clock, Effect, Option, Ref } from "effect";
import { pendingTransformStatus, scheduleImageTransform } from "#imageTransforms";
import { scheduleConversationAssetsSync } from "#meilisearchSync";
import { defineServerEffectMutator } from "#zero/effect/server";

export const MAX_COPY_ATTACHMENTS = 200;
export const MAX_COPY_ATTACHMENT_BYTES = 1024 * 1024 * 1024;

export const aiCopyServerMutators = {
  copyConversation: defineServerEffectMutator(
    CopyConversationArgsSchema,
    Effect.fn("ai.copyConversation.server")(function* ({
      args: { sourceConversationId, newConversationId, participantId, readStateId },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;
      const s3 = yield* S3Service;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx.run(
        builder.memberAgentConversation.where("id", "=", newConversationId).one(),
      );

      if (existing) return;

      const source = yield* tx
        .run(
          accessibleAgentConversationById(
            { memberId: ctx.memberId },
            sourceConversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (source.eventCount > MAX_COPY_EVENTS) {
        return yield* new NotAllowedException({
          message: "This conversation is too large to copy",
        });
      }

      yield* aiCopyClientMutators.copyConversation.effect({
        args: { sourceConversationId, newConversationId, participantId, readStateId },
        ctx,
      });

      const events = yield* tx.run(
        builder.memberAgentConversationEvent
          .where("conversationId", "=", sourceConversationId)
          .orderBy("sortPath", "asc")
          .limit(MAX_COPY_EVENTS + 1)
          .related("userMessage", (message) =>
            message.related("attachments", (attachment) =>
              attachment.orderBy("position", "asc").related("fileUpload"),
            ),
          )
          .related("assistantMessage", (message) =>
            message.related("attachments", (attachment) =>
              attachment.orderBy("position", "asc").related("fileUpload"),
            ),
          )
          .related("systemEvent"),
      );

      if (events.length > MAX_COPY_EVENTS) {
        return yield* new NotAllowedException({
          message: "This conversation is too large to copy",
        });
      }

      const attachedFiles = Array.filterMap(
        Array.flatMap(events, (event) => [
          ...(event.userMessage?.attachments ?? []),
          ...(event.assistantMessage?.attachments ?? []),
        ]),
        (attachment) => Option.fromNullable(attachment.fileUpload),
      );

      if (attachedFiles.length > MAX_COPY_ATTACHMENTS) {
        return yield* new NotAllowedException({
          message: "This conversation has too many attachments to copy",
        });
      }
      if (
        Array.reduce(attachedFiles, 0, (total, file) => total + file.fileSize) >
        MAX_COPY_ATTACHMENT_BYTES
      ) {
        return yield* new NotAllowedException({
          message: "This conversation's attachments are too large to copy",
        });
      }

      const copiedObjectKeys = yield* Ref.make<readonly string[]>([]);
      const copyAttachment = Effect.fn("ai.copyConversation.copyAttachment")(function* (
        sourceKey: string,
        destinationKey: string,
      ) {
        yield* s3.copyAgentAttachment({ sourceKey, destinationKey });
        yield* Ref.update(copiedObjectKeys, (keys) => [...keys, destinationKey]);
      });
      const persist = Effect.gen(function* () {
        const copied = yield* Effect.forEach(events, (event) =>
          Effect.gen(function* () {
            if (event.userMessage) {
              const messageId = createId();

              yield* tx.mutate.memberAgentConversationUserMessage.insert({
                id: messageId,
                conversationId: newConversationId,
                authorId: event.userMessage.authorId,
                content: event.userMessage.content,
                schemaVersion: event.userMessage.schemaVersion,
                createdAt: event.userMessage.createdAt,
                updatedAt: event.userMessage.updatedAt,
              });
              yield* tx.mutate.memberAgentConversationEvent.insert({
                id: createUlid(now),
                conversationId: newConversationId,
                sortPath: event.sortPath,
                userMessageId: messageId,
              });

              yield* Effect.forEach(
                event.userMessage.attachments,
                (attachment, position) =>
                  Effect.gen(function* () {
                    const fileUpload = yield* Option.fromNullable(attachment.fileUpload);
                    const fileUploadId = createId();
                    const destinationKey = `${source.organizationId}/${newConversationId}/${messageId}/${fileUploadId}-${fileUpload.fileName}`;

                    yield* copyAttachment(fileUpload.objectUrl, destinationKey);
                    yield* tx.mutate.fileUpload.insert({
                      id: fileUploadId,
                      fileName: fileUpload.fileName,
                      mimeType: fileUpload.mimeType,
                      fileSize: fileUpload.fileSize,
                      memberId: ctx.memberId,
                      uploadLocation: null,
                      locationId: messageId,
                      bucket: s3.agentAttachmentsBucket,
                      objectUrl: destinationKey,
                      status: "Uploaded",
                      agentAttachmentSource: fileUpload.agentAttachmentSource,
                      width: fileUpload.width,
                      height: fileUpload.height,
                      blurhash: fileUpload.blurhash,
                      imageAnimated: fileUpload.imageAnimated,
                      ...pendingTransformStatus({
                        fileName: fileUpload.fileName,
                        mimeType: fileUpload.mimeType,
                      }),
                      transformRevision: 0,
                      renderedPageCount: 0,
                      createdAt: now,
                      updatedAt: now,
                    });
                    yield* defer(scheduleImageTransform({ _tag: "file", fileUploadId })).pipe(
                      Effect.when(() => isRasterImageMimeType(fileUpload.mimeType)),
                    );
                    yield* tx.mutate.memberAgentConversationAttachment.insert({
                      id: createId(),
                      fileUploadId,
                      userMessageId: messageId,
                      assistantMessageId: null,
                      position,
                      createdAt: now,
                    });
                  }),
                { discard: true },
              );

              return Option.some("message" as const);
            }

            if (event.assistantMessage) {
              const messageId = createId();
              const settled = settledCopiedAssistantMessage(
                event.assistantMessage.message,
                messageId,
              );

              if (Option.isNone(settled)) return Option.none();

              yield* tx.mutate.memberAgentConversationAssistantMessage.insert({
                id: messageId,
                conversationId: newConversationId,
                triggeredById: event.assistantMessage.triggeredById,
                message: settled.value,
                schemaVersion: event.assistantMessage.schemaVersion,
                modelProvider: event.assistantMessage.modelProvider,
                modelId: event.assistantMessage.modelId,
                reasoningEffort: event.assistantMessage.reasoningEffort,
                createdAt: event.assistantMessage.createdAt,
                updatedAt: event.assistantMessage.updatedAt,
              });
              yield* tx.mutate.memberAgentConversationEvent.insert({
                id: createUlid(now),
                conversationId: newConversationId,
                sortPath: event.sortPath,
                assistantMessageId: messageId,
              });

              yield* Effect.forEach(
                event.assistantMessage.attachments,
                (attachment, position) =>
                  Effect.gen(function* () {
                    const fileUpload = yield* Option.fromNullable(attachment.fileUpload);
                    const fileUploadId = createId();
                    const destinationKey = `${source.organizationId}/${newConversationId}/${messageId}/${fileUploadId}-${fileUpload.fileName}`;

                    yield* copyAttachment(fileUpload.objectUrl, destinationKey);
                    yield* tx.mutate.fileUpload.insert({
                      id: fileUploadId,
                      fileName: fileUpload.fileName,
                      mimeType: fileUpload.mimeType,
                      fileSize: fileUpload.fileSize,
                      memberId: ctx.memberId,
                      uploadLocation: null,
                      locationId: messageId,
                      bucket: s3.agentAttachmentsBucket,
                      objectUrl: destinationKey,
                      status: "Uploaded",
                      agentAttachmentSource: fileUpload.agentAttachmentSource,
                      width: fileUpload.width,
                      height: fileUpload.height,
                      blurhash: fileUpload.blurhash,
                      imageAnimated: fileUpload.imageAnimated,
                      ...pendingTransformStatus({
                        fileName: fileUpload.fileName,
                        mimeType: fileUpload.mimeType,
                      }),
                      transformRevision: 0,
                      renderedPageCount: 0,
                      createdAt: now,
                      updatedAt: now,
                    });
                    yield* defer(scheduleImageTransform({ _tag: "file", fileUploadId })).pipe(
                      Effect.when(() => isRasterImageMimeType(fileUpload.mimeType)),
                    );
                    yield* tx.mutate.memberAgentConversationAttachment.insert({
                      id: createId(),
                      fileUploadId,
                      userMessageId: null,
                      assistantMessageId: messageId,
                      position,
                      createdAt: now,
                    });
                  }),
                { discard: true },
              );

              return Option.some("message" as const);
            }

            if (event.systemEvent) {
              const systemEventId = createId();

              yield* tx.mutate.memberAgentConversationSystemEvent.insert({
                id: systemEventId,
                conversationId: newConversationId,
                actorId: event.systemEvent.actorId,
                kind: event.systemEvent.kind,
                data: event.systemEvent.data,
                schemaVersion: event.systemEvent.schemaVersion,
                createdAt: event.systemEvent.createdAt,
                updatedAt: event.systemEvent.updatedAt,
              });
              yield* tx.mutate.memberAgentConversationEvent.insert({
                id: createUlid(now),
                conversationId: newConversationId,
                sortPath: event.sortPath,
                systemEventId,
              });

              return Option.some("system" as const);
            }

            return Option.none();
          }),
        );

        const copiedKinds = Array.getSomes(copied);

        yield* tx.mutate.memberAgentConversation.update({
          id: newConversationId,
          eventCount: copiedKinds.length,
          messageCount: Array.filter(copiedKinds, (kind) => kind === "message").length,
        });

        const summaries = yield* tx.run(
          builder.memberAgentConversationSummary
            .where("memberAgentConversationId", "=", sourceConversationId)
            .where("deletedAt", "IS", null),
        );

        yield* Effect.forEach(
          summaries,
          (summary) =>
            tx.mutate.memberAgentConversationSummary.insert({
              id: createId(),
              memberAgentConversationId: newConversationId,
              summary: summary.summary,
              createdAt: summary.createdAt,
              updatedAt: summary.updatedAt,
            }),
          { discard: true },
        );

        const artifacts = yield* tx.run(
          builder.memberAgentConversationArtifact
            .where("memberAgentConversationId", "=", sourceConversationId)
            .where("deletedAt", "IS", null),
        );

        yield* Effect.forEach(
          artifacts,
          (artifact) =>
            tx.mutate.memberAgentConversationArtifact.insert({
              id: createId(),
              memberAgentConversationId: newConversationId,
              artifactType: artifact.artifactType,
              artifactData: artifact.artifactData,
              createdAt: artifact.createdAt,
              updatedAt: artifact.updatedAt,
            }),
          { discard: true },
        );
      });

      yield* persist.pipe(
        Effect.catchAllCause((cause) =>
          Ref.get(copiedObjectKeys).pipe(
            Effect.flatMap((keys) =>
              Effect.forEach(keys, s3.deleteAgentAttachment, {
                concurrency: 5,
                discard: true,
              }).pipe(Effect.ignore),
            ),
            Effect.andThen(Effect.failCause(cause)),
          ),
        ),
      );

      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        session.capture("agent_conversation_copied", {
          conversation_id: newConversationId,
          source_conversation_id: sourceConversationId,
        }),
        scheduleConversationAssetsSync(newConversationId),
      );
    }),
  ),
};
