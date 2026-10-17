import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { createId } from "@paralleldrive/cuid2";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import { assembleAssistantMessageRow } from "@reintersect/database/agentTranscript/prisma";
import { createUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { isRasterImageMimeType } from "@reintersect/effect/imageVariants";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { accessibleAgentConversationById, conversationTurnState } from "@reintersect/zero/helpers";
import {
  aiCopyClientMutators,
  assistantMessageColumns,
  CopyConversationArgsSchema,
  MAX_COPY_EVENTS,
  StoredJsonValue,
  settledCopiedAssistantMessage,
  updateConversationState,
  upsertTranscriptRows,
} from "@reintersect/zero/mutations";
import { Array, Clock, Effect, Option, Predicate, Ref, Schema } from "effect";
import { pendingTransformStatus, scheduleImageTransform } from "#imageTransforms";
import { scheduleConversationAssetsSync } from "#meilisearchSync";
import { copyStoredOutputs, storedOutputCopies } from "#mutations/server/ai/copyStoredOutputs";
import { defineServerEffectMutator } from "#zero/effect/server";

export const MAX_COPY_ATTACHMENTS = 200;
export const MAX_COPY_ATTACHMENT_BYTES = 1024 * 1024 * 1024;
export const MAX_COPY_ROWS = 10_000;

const StoredTranscriptPart = Schema.declare(
  (value): value is TranscriptPart => Predicate.hasProperty(value, "type"),
  { identifier: "StoredTranscriptPart" },
);

const StoredAssistantTranscript = Schema.Struct({
  id: Schema.String,
  message: Schema.Struct({
    id: Schema.String,
    role: Schema.Literal("assistant"),
    metadata: Schema.optionalWith(StoredJsonValue, { default: () => ({}) }),
    parts: Schema.mutable(Schema.Array(StoredTranscriptPart)),
  }),
  segments: Schema.Array(
    Schema.Struct({ anchor: Schema.Number, part: Schema.NullOr(StoredTranscriptPart) }),
  ),
  items: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      partIndex: Schema.Number,
      detail: Schema.optionalWith(Schema.NullOr(Schema.Struct({ part: StoredTranscriptPart })), {
        default: () => null,
      }),
    }),
  ),
});

const SettledAssistantParts = Schema.Struct({ parts: Schema.Array(StoredTranscriptPart) });

const PendingReplySummary = Schema.Struct({
  pendingClientTools: Schema.Array(Schema.Struct({ toolCallId: Schema.String })),
});

interface CopiedMessageOwner {
  readonly messageId: string;
  readonly role: "user" | "assistant";
}

export const aiCopyServerMutators = {
  copyConversation: defineServerEffectMutator(
    CopyConversationArgsSchema,
    Effect.fn("ai.copyConversation.server")(function* ({
      args: {
        sourceConversationId,
        throughAssistantMessageId,
        newConversationId,
        participantId,
        readStateId,
      },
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
          )(builder.memberAgentConversation)
            .related("state")
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const cutoff = yield* Option.match(Option.fromNullable(throughAssistantMessageId), {
        onNone: () => Effect.void,
        onSome: (messageId) =>
          tx
            .run(
              builder.memberAgentConversationEvent
                .where("conversationId", "=", sourceConversationId)
                .where("parentId", "IS", null)
                .where("assistantMessageId", "=", messageId)
                .related("assistantMessage")
                .one(),
            )
            .pipe(Effect.andThen(Option.fromNullable)),
      });

      if (
        cutoff !== undefined &&
        (cutoff.assistantMessage?.completedAt == null ||
          Schema.decodeUnknownOption(PendingReplySummary)(
            cutoff.assistantMessage.transcriptSummary,
          ).pipe(Option.exists((summary) => summary.pendingClientTools.length > 0)))
      ) {
        return yield* new NotAllowedException({ message: "This reply is not complete" });
      }

      if (cutoff === undefined && conversationTurnState(source).eventCount > MAX_COPY_EVENTS) {
        return yield* new NotAllowedException({
          message: "This conversation is too large to copy",
        });
      }

      yield* aiCopyClientMutators.copyConversation.effect({
        args: {
          sourceConversationId,
          throughAssistantMessageId,
          newConversationId,
          participantId,
          readStateId,
        },
        ctx,
      });

      const history = builder.memberAgentConversationEvent
        .where("conversationId", "=", sourceConversationId)
        .where("parentId", "IS", null);

      const events = yield* tx.run(
        (cutoff === undefined ? history : history.where("sortPath", "<=", cutoff.sortPath))
          .orderBy("sortPath", "asc")
          .limit(MAX_COPY_EVENTS + 1)
          .related("userMessage", (message) =>
            message.related("attachments", (attachment) =>
              attachment.orderBy("position", "asc").related("fileUpload"),
            ),
          )
          .related("assistantMessage", (message) =>
            message
              .related("attachments", (attachment) =>
                attachment.orderBy("position", "asc").related("fileUpload"),
              )
              .related("segments", (segment) => segment.orderBy("anchor", "asc"))
              .related("items", (item) => item.orderBy("partIndex", "asc").related("detail")),
          )
          .related("systemEvent"),
      );

      const copiedRows = Array.reduce(
        events,
        events.length,
        (total, { assistantMessage }) =>
          total +
          2 * ((assistantMessage?.segments.length ?? 0) + (assistantMessage?.items.length ?? 0)),
      );

      if (events.length > MAX_COPY_EVENTS || copiedRows > MAX_COPY_ROWS) {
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
      const copyMessageAttachments = Effect.fn("ai.copyConversation.copyMessageAttachments")(
        (
          attachments: NonNullable<(typeof events)[number]["userMessage"]>["attachments"],
          { messageId, role }: CopiedMessageOwner,
        ) =>
          Effect.forEach(
            attachments,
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
                  userMessageId: role === "user" ? messageId : null,
                  assistantMessageId: role === "assistant" ? messageId : null,
                  position,
                  createdAt: now,
                });
              }),
            { discard: true },
          ),
      );
      const copyUserMessage = Effect.fn("ai.copyConversation.copyUserMessage")(function* (
        userMessage: NonNullable<(typeof events)[number]["userMessage"]>,
        sortPath: string,
      ) {
        const messageId = createId();

        yield* tx.mutate.memberAgentConversationUserMessage.insert({
          id: messageId,
          conversationId: newConversationId,
          authorId: userMessage.authorId,
          content: userMessage.content,
          schemaVersion: userMessage.schemaVersion,
          createdAt: userMessage.createdAt,
          updatedAt: userMessage.updatedAt,
        });
        yield* tx.mutate.memberAgentConversationEvent.insert({
          id: createUlid(now),
          conversationId: newConversationId,
          sortPath,
          userMessageId: messageId,
        });

        yield* copyMessageAttachments(userMessage.attachments, { messageId, role: "user" });

        return Option.some("message" as const);
      });
      const copyAssistantMessage = Effect.fn("ai.copyConversation.copyAssistantMessage")(function* (
        assistantMessage: NonNullable<(typeof events)[number]["assistantMessage"]>,
        sortPath: string,
      ) {
        const messageId = createId();
        const eventId = createUlid(now);
        const transcript = yield* Schema.decodeUnknown(StoredAssistantTranscript)(
          assistantMessage,
        ).pipe(Effect.orDie);
        const assembled = yield* assembleAssistantMessageRow(transcript);
        const storedMessage = yield* Schema.decodeUnknown(StoredJsonValue)(assembled).pipe(
          Effect.orDie,
        );
        const settled = settledCopiedAssistantMessage(storedMessage, messageId).pipe(
          Option.flatMap(Schema.decodeUnknownOption(SettledAssistantParts)),
        );

        if (Option.isNone(settled)) {
          if (assistantMessage.id === throughAssistantMessageId) {
            return yield* new NotAllowedException({
              message: "This reply has no completed content",
            });
          }

          return Option.none();
        }

        const rows = transcriptRows({
          conversationId: newConversationId,
          parentEvent: { id: eventId, sortPath },
          message: {
            id: messageId,
            parts: settled.value.parts,
            metadata: transcript.message.metadata,
          },
          settled: true,
        });

        yield* tx.mutate.memberAgentConversationAssistantMessage.insert({
          id: messageId,
          conversationId: newConversationId,
          triggeredById: assistantMessage.triggeredById,
          ...assistantMessageColumns({
            message: { id: messageId, metadata: transcript.message.metadata },
            rows,
          }),
          completedAt: assistantMessage.completedAt ?? now,
          modelProvider: assistantMessage.modelProvider,
          modelId: assistantMessage.modelId,
          reasoningEffort: assistantMessage.reasoningEffort,
          createdAt: assistantMessage.createdAt,
          updatedAt: assistantMessage.updatedAt,
        });
        yield* tx.mutate.memberAgentConversationEvent.insert({
          id: eventId,
          conversationId: newConversationId,
          sortPath,
          assistantMessageId: messageId,
        });
        yield* upsertTranscriptRows({ rows, now });

        const copies = storedOutputCopies({ sourceItems: assistantMessage.items, rows });

        yield* Effect.when(
          defer(
            copyStoredOutputs({
              sourceConversationId,
              conversationId: newConversationId,
              copies,
            }),
          ),
          () => Array.isNonEmptyReadonlyArray(copies),
        );

        yield* copyMessageAttachments(assistantMessage.attachments, {
          messageId,
          role: "assistant",
        });

        return Option.some("message" as const);
      });
      const copySystemEvent = Effect.fn("ai.copyConversation.copySystemEvent")(function* (
        systemEvent: NonNullable<(typeof events)[number]["systemEvent"]>,
        sortPath: string,
      ) {
        const systemEventId = createId();

        yield* tx.mutate.memberAgentConversationSystemEvent.insert({
          id: systemEventId,
          conversationId: newConversationId,
          actorId: systemEvent.actorId,
          kind: systemEvent.kind,
          data: systemEvent.data,
          schemaVersion: systemEvent.schemaVersion,
          createdAt: systemEvent.createdAt,
          updatedAt: systemEvent.updatedAt,
        });
        yield* tx.mutate.memberAgentConversationEvent.insert({
          id: createUlid(now),
          conversationId: newConversationId,
          sortPath,
          systemEventId,
        });

        return Option.some("system" as const);
      });
      const persist = Effect.gen(function* () {
        const copied = yield* Effect.forEach(events, (event) =>
          Effect.gen(function* () {
            if (event.userMessage) return yield* copyUserMessage(event.userMessage, event.sortPath);
            if (event.assistantMessage) {
              return yield* copyAssistantMessage(event.assistantMessage, event.sortPath);
            }
            if (event.systemEvent) return yield* copySystemEvent(event.systemEvent, event.sortPath);

            return Option.none();
          }),
        );

        const copiedKinds = Array.getSomes(copied);

        yield* updateConversationState({
          id: newConversationId,
          eventCount: copiedKinds.length,
          messageCount: Array.filter(copiedKinds, (kind) => kind === "message").length,
        });
        yield* Effect.transposeMapOption(
          Option.fromNullable(cutoff?.assistantMessage),
          (assistantMessage) =>
            tx.mutate.memberAgentConversation.update({
              id: newConversationId,
              lastMessageAt: assistantMessage.completedAt ?? assistantMessage.createdAt,
              lastRespondedAt: assistantMessage.completedAt,
              lastRespondedById: assistantMessage.triggeredById,
              hasMultipleParticipants:
                Array.dedupe([
                  ctx.memberId,
                  ...Array.filterMap(events, (event) =>
                    Option.fromNullable(
                      event.userMessage?.authorId ?? event.assistantMessage?.triggeredById,
                    ),
                  ),
                ]).length > 1,
            }),
        );

        if (cutoff !== undefined) return;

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
          copy_scope: cutoff === undefined ? "full" : "through_message",
        }),
        scheduleConversationAssetsSync(newConversationId),
      );
    }),
  ),
};
