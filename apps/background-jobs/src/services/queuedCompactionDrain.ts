import type {
  AgentQueuedMessageKind,
  ConversationType,
  ModelProvider,
  ReasoningEffort,
} from "@reintersect/database";
import type { BackgroundJobs } from "#exports/services/backgroundJobs";
import { createId } from "@paralleldrive/cuid2";
import {
  COMPACTION_SYSTEM_EVENT_KIND,
  MANUAL_COMPACTION_STALE_MS,
  PrismaService,
} from "@reintersect/database";
import { CompactionSystemEventDataSchema } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Effect, Option, Schema } from "effect";
import { abandonCompactionEvent, beginCompactionEvent } from "#ai/compaction/index";
import {
  claimQueuedMessage,
  consumeQueuedMessage,
  releaseQueuedMessage,
} from "#exports/services/messageQueue";

export interface DispatchDrainOptions {
  readonly conversationId: string;
  readonly row: {
    readonly id: string;
    readonly kind: AgentQueuedMessageKind;
    readonly authorId: string;
    readonly drainAttempts: number;
    readonly content: PrismaJson.TiptapDocument;
  };
  readonly conversation: {
    readonly memberId: string;
    readonly hasMultipleParticipants: boolean;
    readonly conversationType: ConversationType;
    readonly modelProvider: ModelProvider;
    readonly modelId: string;
    readonly reasoningEffort: ReasoningEffort | null;
  };
}

export interface DispatchDrainCompactionOptions extends DispatchDrainOptions {
  readonly schedule: BackgroundJobs;
  readonly deferDrain: (
    rowId: string,
    drainAttempts: number,
  ) => Effect.Effect<void, unknown, PrismaService>;
}

export const manualCompactionInFlight = Effect.fn("messageQueue.manualCompactionInFlight")(
  function* (conversationId: string, nowMs: number) {
    const db = yield* PrismaService;

    const compactions = yield* db.memberAgentConversationSystemEvent.findMany({
      where: {
        conversationId,
        kind: COMPACTION_SYSTEM_EVENT_KIND,
        actorId: { not: null },
        updatedAt: { gt: new Date(nowMs - MANUAL_COMPACTION_STALE_MS) },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, data: true, updatedAt: true },
    });

    return Array.findFirst(compactions, (event) =>
      Option.exists(
        Schema.decodeUnknownOption(CompactionSystemEventDataSchema)(event.data),
        (data) => data.status === "pending",
      ),
    ).pipe(
      Option.map((event) => ({
        systemEventId: event.id,
        heartbeatAtMs: event.updatedAt.getTime(),
        staleInMs: Math.max(0, event.updatedAt.getTime() + MANUAL_COMPACTION_STALE_MS - nowMs),
      })),
    );
  },
);

export const dispatchDrainCompaction = Effect.fn("messageQueue.dispatchDrainCompaction")(
  function* ({
    conversationId,
    row,
    conversation,
    schedule,
    deferDrain,
  }: DispatchDrainCompactionOptions) {
    const db = yield* PrismaService;
    const redis = yield* RedisClientService;

    const claimId = createId();
    const unlockId = createId();
    const mutex = redis.synchronizedMutex(conversationId);
    const locked = yield* mutex.unsafeLock.pipe(
      Effect.as(true),
      Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
    );

    if (!locked) {
      yield* deferDrain(row.id, row.drainAttempts);

      return;
    }

    const claimed = yield* claimQueuedMessage(row.id, claimId);

    if (Option.isNone(claimed)) {
      yield* mutex.unlock.pipe(Effect.ignore);

      return;
    }

    yield* mutex.passLock(unlockId).pipe(Effect.onError(() => mutex.unlock.pipe(Effect.ignore)));

    const begun = yield* beginCompactionEvent({ conversationId, actorId: row.authorId }).pipe(
      Effect.flatMap((pending) => pending),
      Effect.tapError(() =>
        Effect.all([
          releaseQueuedMessage(row.id, claimId).pipe(Effect.ignore),
          redis.synchronizedMutex(conversationId, { unlockId }).unlock.pipe(Effect.ignore),
        ]),
      ),
    );

    yield* consumeQueuedMessage(row.id, claimId);

    yield* schedule("compact-conversation", {
      idempotencyKey: `compact-${row.id}-${begun.systemEventId}`,
      payload: {
        chatId: conversationId,
        memberId: row.authorId,
        systemEventId: begun.systemEventId,
        conversationType: conversation.conversationType,
        modelProvider: conversation.modelProvider,
        modelId: conversation.modelId,
        reasoningEffort: conversation.reasoningEffort ?? undefined,
        unlockId,
      },
    }).pipe(
      Effect.onError(() =>
        Effect.all([
          db.memberAgentConversationQueuedMessage
            .updateMany({
              where: { id: row.id, status: "Consumed" },
              data: { status: "Pending", claimId: null, claimedAt: null, consumedAt: null },
            })
            .pipe(Effect.ignore),
          abandonCompactionEvent({ conversationId, systemEventId: begun.systemEventId }).pipe(
            Effect.ignore,
          ),
          redis.synchronizedMutex(conversationId, { unlockId }).unlock.pipe(Effect.ignore),
        ]),
      ),
    );
  },
);
