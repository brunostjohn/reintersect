import type { MemberAgentConversationQueuedMessage } from "@reintersect/database";
import type { NativeAttachmentCandidate } from "#ai/nativeAttachments";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import {
  areAttachmentsFinalizedFor,
  messageAttachmentAnalytics,
} from "@reintersect/zero/mutations";
import { Clock, Effect, Option, Schema } from "effect";
import { SearchSyncScheduler } from "#services/searchSync";
import { VideoScheduling } from "#videos/scheduling";

export interface ClaimedSteerRow {
  readonly id: string;
  readonly authorId: string;
  readonly eventId: string | null;
  readonly content: PrismaJson.TiptapDocument;
  readonly author: { readonly user: { firstName: string | null; lastName: string | null } };
  readonly event: {
    readonly userMessage: {
      readonly id: string;
      readonly attachments: ReadonlyArray<NativeAttachmentCandidate>;
    } | null;
  } | null;
}

export class QueuedAttachmentsUnavailableError extends Schema.TaggedError<QueuedAttachmentsUnavailableError>()(
  "QueuedAttachmentsUnavailableError",
  {
    queuedMessageId: Schema.String,
    attachmentCount: Schema.Number,
  },
) {}

interface QueuedAttachmentDeliveryOptions {
  readonly queuedMessageId: string;
  readonly conversationId: string;
  readonly memberId: string;
  readonly organizationId: string;
  readonly userId: string;
}

export const commitQueuedMessageAttachments = Effect.fn("messageQueue.commitAttachments")(
  function* ({
    queuedMessageId,
    conversationId,
    memberId,
    organizationId,
    userId,
  }: QueuedAttachmentDeliveryOptions) {
    const db = yield* PrismaService;
    const analytics = yield* Effect.serviceOption(AnalyticsService);
    const videoScheduling = yield* Effect.serviceOption(VideoScheduling);

    const row = yield* db.memberAgentConversationQueuedMessage.findUnique({
      where: { id: queuedMessageId },
      select: { attachmentIds: true },
    });
    const attachmentIds = row?.attachmentIds ?? [];

    if (attachmentIds.length === 0) return attachmentIds;

    const files = yield* db.fileUpload.findMany({
      where: { id: { in: attachmentIds } },
    });

    if (
      !areAttachmentsFinalizedFor({
        files,
        attachmentIds,
        memberId,
        userMessageId: queuedMessageId,
      })
    ) {
      return yield* new QueuedAttachmentsUnavailableError({
        queuedMessageId,
        attachmentCount: attachmentIds.length,
      });
    }

    const createdAt = new Date(yield* Clock.currentTimeMillis);

    yield* db.memberAgentConversationAttachment.createMany({
      data: attachmentIds.map((fileUploadId, position) => ({
        id: createId(),
        fileUploadId,
        userMessageId: queuedMessageId,
        position,
        createdAt,
      })),
    });

    yield* Option.match(videoScheduling, {
      onNone: () => Effect.void,
      onSome: (scheduling) =>
        Effect.forEach(
          files.filter(({ mimeType }) => mimeType.startsWith("video/")),
          ({ id }) => scheduling.scheduleIngest(id),
          { discard: true },
        ).pipe(
          Effect.catchTags({
            AddJobError: (cause) =>
              Effect.logWarning("Could not schedule the queued video ingest", {
                cause,
                queuedMessageId,
              }),
            GetQueueError: (cause) =>
              Effect.logWarning("Could not schedule the queued video ingest", {
                cause,
                queuedMessageId,
              }),
          }),
        ),
    });

    yield* Option.match(analytics, {
      onNone: () => Effect.void,
      onSome: (service) =>
        service
          .sessionFromCtx({ memberId, orgId: organizationId, userId })
          .capture(
            "agent_message_sent_with_attachments",
            messageAttachmentAnalytics({ files, conversationId, userMessageId: queuedMessageId }),
          )
          .pipe(Effect.ignore),
    });

    return attachmentIds;
  },
);

interface AttachmentSearchSyncOptions {
  readonly attachmentIds: ReadonlyArray<string>;
  readonly queuedMessageId: string;
}

export const scheduleCommittedAttachmentSearchSync = Effect.fn(
  "messageQueue.scheduleAttachmentSearchSync",
)(function* ({ attachmentIds, queuedMessageId }: AttachmentSearchSyncOptions) {
  const searchSync = yield* SearchSyncScheduler;

  yield* Effect.forEach(attachmentIds, searchSync.scheduleAssetSync, { discard: true }).pipe(
    Effect.catchAll((cause) =>
      Effect.logWarning("Could not schedule the attachment search sync", {
        cause,
        queuedMessageId,
      }),
    ),
  );
});

export const steerInjectClaimId = (streamId: string) => `${streamId}-inject`;

export const steerContextClaimId = (streamId: string) => `${streamId}-context`;

export const claimQueuedMessage = Effect.fn("messageQueue.claimQueuedMessage")(function* (
  id: string,
  claimId: string,
) {
  const db = yield* PrismaService;

  const claimedAt = new Date(yield* Clock.currentTimeMillis);
  const claimed = yield* db.memberAgentConversationQueuedMessage.updateMany({
    where: { id, status: "Pending" },
    data: { status: "Claimed", claimId, claimedAt },
  });

  if (claimed.count === 0) return Option.none<MemberAgentConversationQueuedMessage>();

  return Option.some(
    yield* db.memberAgentConversationQueuedMessage.findUniqueOrThrow({ where: { id } }),
  );
});

export const consumeQueuedMessage = Effect.fn("messageQueue.consumeQueuedMessage")(function* (
  id: string,
  claimId: string,
) {
  const db = yield* PrismaService;

  const consumedAt = new Date(yield* Clock.currentTimeMillis);
  const consumed = yield* db.memberAgentConversationQueuedMessage.updateMany({
    where: { id, status: "Claimed", claimId },
    data: { status: "Consumed", consumedAt },
  });

  return consumed.count === 1;
});

export const releaseQueuedMessage = Effect.fn("messageQueue.releaseQueuedMessage")(function* (
  id: string,
  claimId: string,
) {
  const db = yield* PrismaService;

  const released = yield* db.memberAgentConversationQueuedMessage.updateMany({
    where: { id, status: "Claimed", claimId },
    data: { status: "Pending", claimId: null, claimedAt: null },
  });

  return released.count === 1;
});

export const settleQueuedMessageAfterFailure = Effect.fn("messageQueue.settleAfterFailure")(
  function* (id: string, claimId: string) {
    const db = yield* PrismaService;

    const row = yield* db.memberAgentConversationQueuedMessage.findUnique({
      where: { id },
      select: { kind: true },
    });

    if (row === null) return false;

    const delivered = yield* Effect.if(row.kind !== "Queued", {
      onTrue: () => Effect.succeed(true),
      onFalse: () =>
        db.memberAgentConversationUserMessage
          .findUnique({ where: { id }, select: { id: true } })
          .pipe(Effect.map((message) => message !== null)),
    });

    return yield* Effect.if(delivered, {
      onTrue: () => consumeQueuedMessage(id, claimId),
      onFalse: () => releaseQueuedMessage(id, claimId),
    });
  },
);

export const claimPendingSteers = Effect.fn("messageQueue.claimPendingSteers")(function* (
  conversationId: string,
  streamId: string,
) {
  const db = yield* PrismaService;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const rows: ClaimedSteerRow[] = yield* db.memberAgentConversationQueuedMessage.findMany({
        where: { conversationId, kind: "Steer", status: "Pending" },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          authorId: true,
          eventId: true,
          content: true,
          author: { select: { user: { select: { firstName: true, lastName: true } } } },
          event: {
            select: {
              userMessage: {
                select: {
                  id: true,
                  attachments: { orderBy: { position: "asc" }, include: { fileUpload: true } },
                },
              },
            },
          },
        },
      });

      if (rows.length === 0) return rows;

      const claimedAt = new Date(yield* Clock.currentTimeMillis);

      yield* db.memberAgentConversationQueuedMessage.updateMany({
        where: { id: { in: rows.map(({ id }) => id) }, status: "Pending" },
        data: { status: "Claimed", claimId: steerInjectClaimId(streamId), claimedAt },
      });

      return rows;
    }),
  );
});

export const releaseSteerInjectClaims = Effect.fn("messageQueue.releaseSteerInjectClaims")(
  function* (conversationId: string, streamId: string) {
    const db = yield* PrismaService;

    yield* db.memberAgentConversationQueuedMessage.updateMany({
      where: {
        conversationId,
        kind: "Steer",
        status: "Claimed",
        claimId: steerInjectClaimId(streamId),
      },
      data: { status: "Pending", claimId: null, claimedAt: null },
    });
  },
);

export const settleClaimedSteers = Effect.fn("messageQueue.settleClaimedSteers")(function* (
  conversationId: string,
  streamId: string,
  outcome: "consume" | "release",
) {
  const db = yield* PrismaService;

  const settledAt = new Date(yield* Clock.currentTimeMillis);

  yield* db.memberAgentConversationQueuedMessage.updateMany({
    where: {
      conversationId,
      kind: "Steer",
      status: "Claimed",
      claimId: { in: [steerInjectClaimId(streamId), steerContextClaimId(streamId)] },
    },
    data:
      outcome === "consume"
        ? { status: "Consumed", consumedAt: settledAt }
        : { status: "Pending", claimId: null, claimedAt: null },
  });
});

export const claimSteersIncludedInContext = Effect.fn("messageQueue.claimIncludedSteers")(
  function* (conversationId: string, streamId: string, eventIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    if (eventIds.length === 0) return;

    const claimedAt = new Date(yield* Clock.currentTimeMillis);

    yield* db.memberAgentConversationQueuedMessage.updateMany({
      where: { conversationId, kind: "Steer", status: "Pending", eventId: { in: [...eventIds] } },
      data: { status: "Claimed", claimId: steerContextClaimId(streamId), claimedAt },
    });
  },
);
