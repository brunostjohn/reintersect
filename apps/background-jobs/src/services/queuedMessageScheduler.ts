import type {
  AgentQueuedMessageKind,
  Member,
  MemberAgentConversation,
} from "@reintersect/database";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
  updateConversationState,
} from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { AnalyticsProductSchema, CurrentProduct } from "@reintersect/effect/product";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { isForwardedSteerRow } from "@reintersect/zero/mutations";
import { Clock, Duration, Effect, Layer, Option, Schema } from "effect";
import { insertAssistantPlaceholder } from "#ai/persistAssistantResponse";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { claimQueuedMessage, releaseQueuedMessage } from "#exports/services/messageQueue";
import {
  type DispatchDrainOptions,
  dispatchDrainCompaction,
  manualCompactionInFlight,
} from "#services/queuedCompactionDrain";
import {
  QUEUE_DRAIN_SAFETY_DELAY,
  QueuedMessageScheduling,
  type ScheduleQueueDrainSafetyNetOptions,
} from "#services/queuedMessageScheduling";
import { reapDeadStream } from "#services/queuedRunReaping";

const STALE_QUEUED_CLAIM_TIMEOUT = Duration.minutes(10);
const GENERATION_REQUEST_STALE_MS = 30_000;

const generationActive = (
  conversation: {
    readonly ongoingStreamId: string | null;
    readonly generationRequestedAt: Date | null;
  },
  nowMs: number,
) =>
  conversation.ongoingStreamId !== null ||
  (conversation.generationRequestedAt !== null &&
    nowMs - conversation.generationRequestedAt.getTime() < GENERATION_REQUEST_STALE_MS);

const drainModelReady = (
  conversation: MemberAgentConversation,
): conversation is MemberAgentConversation & {
  readonly modelProvider: NonNullable<MemberAgentConversation["modelProvider"]>;
  readonly modelId: string;
} => conversation.modelProvider !== null && conversation.modelId !== null;

const drainAuthorAllowed = (author: Member, conversation: MemberAgentConversation) =>
  !author.deactivated && author.organizationId === conversation.organizationId;

export const QueuedMessageSchedulerLive = Layer.effect(
  QueuedMessageScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    const scheduleDrainJob = Effect.fn("messageQueue.scheduleDrainJob")(function* (
      conversationId: string,
      idempotencyKey: string,
      delay = Duration.zero,
    ) {
      yield* schedule("drain-queued-messages", {
        payload: { conversationId },
        idempotencyKey,
        delay: Duration.toMillis(delay),
        attempts: 8,
        backoff: { type: "exponential", delay: 1000 },
      });
    });

    const deferQueueDrain = Effect.fn("messageQueue.deferQueueDrain")(function* (
      conversationId: string,
      rowId: string,
      drainAttempts: number,
    ) {
      const db = yield* PrismaService;

      const attempt = drainAttempts + 1;
      const retry = yield* db.memberAgentConversationQueuedMessage.updateMany({
        where: { id: rowId, status: "Pending", drainAttempts },
        data: { drainAttempts: attempt },
      });

      yield* scheduleDrainJob(conversationId, `${rowId}-${attempt}`, Duration.seconds(1)).pipe(
        Effect.when(() => retry.count === 1),
      );
    });

    const reclaimStaleQueuedMessage = Effect.fn("messageQueue.reclaimStaleQueuedMessage")(
      function* (row: { readonly id: string; readonly claimedAt: Date | null }) {
        const db = yield* PrismaService;

        if (row.claimedAt === null) return false;

        const released = yield* db.memberAgentConversationQueuedMessage.updateMany({
          where: { id: row.id, status: "Claimed", claimedAt: row.claimedAt },
          data: { status: "Pending", claimId: null, claimedAt: null },
        });

        return released.count === 1;
      },
    );

    const removeIneligibleRow = Effect.fn("messageQueue.removeIneligibleRow")(function* (row: {
      readonly id: string;
      readonly kind: AgentQueuedMessageKind;
    }) {
      const db = yield* PrismaService;

      const consumedAt = new Date(yield* Clock.currentTimeMillis);

      yield* Effect.if(row.kind === "Steer", {
        onTrue: () =>
          db.memberAgentConversationQueuedMessage.updateMany({
            where: { id: row.id, status: "Pending" },
            data: { status: "Consumed", consumedAt },
          }),
        onFalse: () =>
          db.memberAgentConversationQueuedMessage.deleteMany({
            where: { id: row.id, status: "Pending" },
          }),
      });
    });

    const drainBlocked = Effect.fn("messageQueue.drainBlocked")(function* (
      conversationId: string,
      nowMs: number,
      staleClaimCutoff: Date,
    ) {
      const db = yield* PrismaService;

      const row = yield* db.memberAgentConversation.findUnique({
        where: { id: conversationId },
        select: conversationTurnStateSelect,
      });

      if (row === null) return true;

      const lifecycle = conversationTurnState(row);

      if (lifecycle.queuePausedAt !== null) return true;

      if (lifecycle.ongoingStreamId !== null) {
        yield* reapDeadStream({ conversationId, nowMs, streamId: lifecycle.ongoingStreamId });

        return true;
      }

      if (generationActive(lifecycle, nowMs)) return true;

      const compaction = yield* manualCompactionInFlight(conversationId, nowMs);

      if (Option.isSome(compaction)) {
        yield* scheduleDrainJob(
          conversationId,
          `compaction-${compaction.value.systemEventId}-${compaction.value.heartbeatAtMs}`,
          Duration.millis(compaction.value.staleInMs),
        );

        return true;
      }

      const continuationPending = yield* db.memberAgentConversationTask.findFirst({
        where: {
          conversationId,
          OR: [
            { continuationState: "Pending" },
            { continuationState: "Claimed", continuationClaimedAt: { gte: staleClaimCutoff } },
          ],
        },
        select: { id: true },
      });

      return continuationPending !== null;
    });

    const selectDrainHead = Effect.fn("messageQueue.selectDrainHead")(function* (
      conversationId: string,
      staleClaimCutoff: Date,
    ) {
      const db = yield* PrismaService;

      const drainable = {
        conversation: { deletedAt: null },
        OR: [
          { status: "Pending" as const },
          { status: "Claimed" as const, claimedAt: { lt: staleClaimCutoff } },
        ],
      };
      const steerHead = yield* db.memberAgentConversationQueuedMessage.findFirst({
        where: { conversationId, kind: "Steer", ...drainable },
        orderBy: { createdAt: "asc" },
        include: { author: true, conversation: true },
      });

      if (steerHead !== null) return steerHead;

      return yield* db.memberAgentConversationQueuedMessage.findFirst({
        where: { conversationId, kind: { in: ["Queued", "Compact"] }, ...drainable },
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
        include: { author: true, conversation: true },
      });
    });

    const messageDelivered = Effect.fn("messageQueue.messageDelivered")(function* (row: {
      readonly id: string;
      readonly kind: AgentQueuedMessageKind;
    }) {
      const db = yield* PrismaService;

      if (row.kind === "Steer") return true;

      const message = yield* db.memberAgentConversationUserMessage.findUnique({
        where: { id: row.id },
        select: { id: true },
      });

      return message !== null;
    });

    const dispatchDrainRun = Effect.fn("messageQueue.dispatchDrainRun")(function* ({
      conversationId,
      row,
      conversation,
    }: DispatchDrainOptions) {
      const db = yield* PrismaService;
      const redis = yield* RedisClientService;

      const delivered = yield* messageDelivered(row);
      const streamId = createId();
      const unlockId = createId();
      const mutex = redis.synchronizedMutex(conversationId);
      const locked = yield* mutex.unsafeLock.pipe(
        Effect.as(true),
        Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
      );

      if (!locked) {
        yield* deferQueueDrain(conversationId, row.id, row.drainAttempts);

        return;
      }

      const claimed = yield* claimQueuedMessage(row.id, streamId);

      if (Option.isNone(claimed)) {
        yield* mutex.unlock.pipe(Effect.ignore);

        return;
      }

      yield* mutex.passLock(unlockId).pipe(Effect.onError(() => mutex.unlock.pipe(Effect.ignore)));

      const now = yield* Clock.currentTimeMillis;
      const userEventId = delivered ? undefined : createUlid(now);
      const assistantMessageId = createId();
      const generationRequestedAt = new Date(now);
      const generationMemberId = isForwardedSteerRow(row) ? conversation.memberId : row.authorId;

      yield* updateConversationState({
        conversationId,
        data: { generationRequestedAt, generationRequestedById: generationMemberId },
      });

      if (generationMemberId !== conversation.memberId && !conversation.hasMultipleParticipants) {
        yield* db.memberAgentConversation.updateMany({
          where: { id: conversationId, hasMultipleParticipants: false },
          data: { hasMultipleParticipants: true },
        });
      }

      yield* db.$transaction(
        insertAssistantPlaceholder({
          chatId: conversationId,
          assistantMessageId,
          startedAt: now,
          triggeredById: generationMemberId,
          modelProvider: conversation.modelProvider,
          modelId: conversation.modelId,
          reasoningEffort: conversation.reasoningEffort ?? undefined,
          afterSortPath: userEventId,
        }),
      );

      yield* schedule("run-generation", {
        idempotencyKey: `queued-message-${row.id}-${streamId}`,
        payload: {
          memberId: generationMemberId,
          queuedMessageId: row.id,
          chatId: conversationId,
          conversationType: conversation.conversationType,
          modelProvider: conversation.modelProvider,
          modelId: conversation.modelId,
          streamId,
          reasoningEffort: conversation.reasoningEffort ?? undefined,
          unlockId,
          assistantMessageId,
          ...(userEventId !== undefined && {
            eventId: userEventId,
            newUiMessage: {
              id: row.id,
              role: "user" as const,
              parts: [{ type: "data-userContent" as const, data: row.content }],
            },
          }),
        },
      }).pipe(
        Effect.onError(() =>
          Effect.all([
            releaseQueuedMessage(row.id, streamId).pipe(Effect.ignore),
            db.memberAgentConversationEvent
              .deleteMany({ where: { assistantMessageId } })
              .pipe(Effect.ignore),
            db.memberAgentConversationAssistantMessage
              .deleteMany({ where: { id: assistantMessageId } })
              .pipe(Effect.ignore),
            updateConversationState({
              conversationId,
              where: { ongoingStreamId: null, generationRequestedAt },
              data: { generationRequestedAt: null, generationRequestedById: null },
            }).pipe(Effect.ignore),
            redis.synchronizedMutex(conversationId, { unlockId }).unlock.pipe(Effect.ignore),
          ]),
        ),
      );
    });

    const scheduleQueueDrain = Effect.fn("messageQueue.scheduleQueueDrain")(function* (
      conversationId: string,
    ) {
      const nowMs = yield* Clock.currentTimeMillis;
      const staleClaimCutoff = new Date(nowMs - Duration.toMillis(STALE_QUEUED_CLAIM_TIMEOUT));

      if (yield* drainBlocked(conversationId, nowMs, staleClaimCutoff)) return;

      const head = yield* selectDrainHead(conversationId, staleClaimCutoff);

      if (head === null) return;
      if (head.status === "Claimed" && !(yield* reclaimStaleQueuedMessage(head))) return;

      const { conversation } = head;

      if (!drainModelReady(conversation)) return;

      if (!drainAuthorAllowed(head.author, conversation)) {
        yield* removeIneligibleRow(head);
        yield* scheduleDrainJob(conversationId, `ineligible-${head.id}`);

        return;
      }

      yield* Effect.if(head.kind === "Compact", {
        onTrue: () =>
          dispatchDrainCompaction({
            conversationId,
            row: head,
            conversation,
            schedule,
            deferDrain: (rowId, drainAttempts) =>
              deferQueueDrain(conversationId, rowId, drainAttempts),
          }),
        onFalse: () => dispatchDrainRun({ conversationId, row: head, conversation }),
      }).pipe(
        Effect.locally(
          CurrentProduct,
          Schema.decodeUnknownOption(AnalyticsProductSchema)(head.product).pipe(
            Option.getOrElse(() => "unknown" as const),
          ),
        ),
      );
    });

    return {
      scheduleQueueDrain,
      scheduleQueueDrainSafetyNet: ({
        conversationId,
        idempotencyKey,
      }: ScheduleQueueDrainSafetyNetOptions) =>
        scheduleDrainJob(conversationId, idempotencyKey, QUEUE_DRAIN_SAFETY_DELAY),
    };
  }),
);
