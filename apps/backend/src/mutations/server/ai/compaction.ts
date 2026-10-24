import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { updateConversationState } from "@reintersect/database/turnState";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  CredentialOwner,
  RedisClientService,
  validateModelSelection,
} from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import {
  aiClientMutators,
  CompactConversationArgsSchema,
  consumeBankedCompaction,
  EnqueueCompactionArgsSchema,
  guardAgentModel,
  guardCompactable,
  insertCompactionRows,
} from "@reintersect/zero/mutations";
import { acquireGenerationLock } from "@reintersect/zero/server";
import { Clock, Effect, Option } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";
import { clampedNextSortPath, deferQueueDrainSafetyNet } from "./queue.ts";

interface CompactionScheduleRollbackOptions {
  readonly conversationId: string;
  readonly systemEventId: string;
  readonly queuedMessageId: string | undefined;
  readonly unlockId: string;
}

const withCompactionScheduleRollback = <A, E, R>(
  schedule: Effect.Effect<A, E, R>,
  { conversationId, systemEventId, queuedMessageId, unlockId }: CompactionScheduleRollbackOptions,
) =>
  schedule.pipe(
    Effect.catchAll((error) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;

        yield* Effect.logError("Failed to schedule the compact-conversation job", error);
        yield* db.$transaction(
          Effect.gen(function* () {
            const removed = yield* db.memberAgentConversationEvent.deleteMany({
              where: { systemEventId },
            });
            yield* db.memberAgentConversationSystemEvent.deleteMany({
              where: { id: systemEventId },
            });
            yield* updateConversationState({
              conversationId,
              data: { eventCount: { decrement: removed.count } },
            });
            yield* db.memberAgentConversationQueuedMessage
              .updateMany({
                where: { id: queuedMessageId!, status: "Consumed" },
                data: { status: "Pending", consumedAt: null },
              })
              .pipe(Effect.when(() => queuedMessageId !== undefined));
          }),
        );
        yield* redis.synchronizedMutex(conversationId, { unlockId }).unlock.pipe(Effect.ignore);
      }),
    ),
  );

export const aiCompactionServerMutators = {
  compactConversation: defineServerEffectMutator(
    CompactConversationArgsSchema,
    Effect.fn("ai.compactConversation.server")(function* ({
      args: {
        conversationId,
        systemEventId,
        eventId,
        participantId,
        modelProvider,
        modelId,
        reasoningEffort,
        queuedMessageId,
      },
      ctx: { memberId, userId },
    }) {
      const tx = yield* TransactionService;
      const scheduleJob = yield* BackgroundJobs;
      const now = yield* Clock.currentTimeMillis;

      yield* Effect.annotateCurrentSpan({
        "gen_ai.conversation.id": conversationId,
        "gen_ai.provider.name": modelProvider,
        "gen_ai.request.model": modelId,
        "reintersect.compaction.system_event_id": systemEventId,
      });

      const existing = yield* tx.run(
        builder.memberAgentConversationSystemEvent.where("id", "=", systemEventId).one(),
      );

      if (existing) return;

      yield* validateModelSelection({
        modelProvider,
        owner: CredentialOwner.User({ userId }),
        modelId,
        reasoningEffort,
      }).pipe(
        Effect.catchTags({
          ModelCredentialsMissingError: () =>
            new NotAllowedException({
              message: "Connect this model provider before compacting.",
            }),
          ModelNotAvailableError: () =>
            new NotAllowedException({
              message: "This model isn't available on your subscription.",
            }),
          ReasoningEffortUnsupportedError: () =>
            new NotAllowedException({
              message: "This model doesn't support the selected reasoning effort.",
            }),
        }),
      );

      const conversation = yield* guardCompactable({ conversationId, memberId, now });

      yield* guardAgentModel({ conversationType: conversation.conversationType, modelProvider });

      yield* Effect.transposeMapOption(Option.fromNullable(queuedMessageId), (rowId) =>
        consumeBankedCompaction({ conversationId, queuedMessageId: rowId, now }),
      );

      const sortPath = yield* clampedNextSortPath(conversationId, eventId, now);

      yield* insertCompactionRows({
        conversationId,
        memberId,
        participantId,
        systemEventId,
        eventId,
        sortPath,
        now,
      });

      const unlockId = yield* acquireGenerationLock(conversationId);

      yield* defer(
        withCompactionScheduleRollback(
          scheduleJob("compact-conversation", {
            idempotencyKey: systemEventId,
            payload: {
              chatId: conversationId,
              memberId,
              systemEventId,
              conversationType: conversation.conversationType,
              modelProvider,
              modelId,
              reasoningEffort,
              unlockId,
            },
          }),
          { conversationId, systemEventId, queuedMessageId, unlockId },
        ),
      );
    }),
  ),

  enqueueCompaction: defineServerEffectMutator(
    EnqueueCompactionArgsSchema,
    Effect.fn("ai.enqueueCompaction.server")(function* ({ args, ctx }) {
      yield* aiClientMutators.enqueueCompaction.effect({ args, ctx });

      yield* deferQueueDrainSafetyNet(args.conversationId, `enqueue-compact-${args.id}`);
    }),
  ),
};
