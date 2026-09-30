import type { LayersProvidedByMainLive } from "#layers";
import { PrismaService } from "@reintersect/database";
import { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import {
  AnalyticsService,
  CurrentUser,
  RedisClientService,
  UserModelCredentials,
  validateModelSelection,
} from "@reintersect/effect/services";
import { Effect, Exit, Option, Schema } from "effect";
import {
  abandonCompactionEvent,
  compactConversation,
  summarizeCompaction,
} from "#ai/compaction/index";
import { resolveSensitiveValues } from "#ai/sensitiveValues";
import { createJob } from "#lib/jobs/index";
import { loadConversationPrivacy } from "#services/conversationPrivacy";
import { QueuedMessageScheduling } from "#services/queuedMessageScheduling";

export const CompactConversation = createJob({
  id: "compact-conversation",
  payload: Schema.Struct({
    chatId: Schema.String,
    memberId: Schema.String,
    systemEventId: Schema.String,
    modelProvider: ModelProviderSchema,
    modelId: Schema.String,
    reasoningEffort: Schema.optional(ReasoningEffort),
    unlockId: Schema.String,
  }),
  run: Effect.fn("jobs.compactConversation")(function* ({
    chatId,
    memberId,
    systemEventId,
    modelProvider,
    modelId,
    reasoningEffort,
    unlockId,
  }) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;
    const redis = yield* RedisClientService;
    const queuedMessageScheduling = yield* QueuedMessageScheduling;
    const runtime = yield* Effect.runtime<LayersProvidedByMainLive>();

    const systemEvent = yield* db.memberAgentConversationSystemEvent
      .findUnique({
        where: { id: systemEventId, conversationId: chatId },
        select: { createdAt: true },
      })
      .pipe(Effect.orElseSucceed(() => null));

    yield* Effect.annotateCurrentSpan({
      "gen_ai.conversation.id": chatId,
      "gen_ai.provider.name": modelProvider,
      "gen_ai.request.model": modelId,
      "reintersect.compaction.system_event_id": systemEventId,
    });

    yield* Effect.addFinalizer(() =>
      queuedMessageScheduling.scheduleQueueDrain(chatId).pipe(Effect.ignore),
    );

    yield* Effect.addFinalizer((exit) =>
      abandonCompactionEvent({ conversationId: chatId, systemEventId }).pipe(
        Effect.tap(() =>
          Effect.gen(function* () {
            const member = yield* db.member.findUnique({
              where: { id: memberId },
              select: { userId: true, organizationId: true },
            });

            if (!(member && systemEvent)) return;

            yield* analytics
              .forSubject({ memberId, orgId: member.organizationId, userId: member.userId })
              .capture(
                "agent_conversation_compacted",
                {
                  conversation_id: chatId,
                  system_event_id: systemEventId,
                  outcome: "abandoned",
                  reason: "job_failed",
                  trigger: "manual",
                  $insert_id: `agent-compaction-${systemEventId}`,
                },
                { timestamp: systemEvent.createdAt },
              );
          }),
        ),
        Effect.when(() => Exit.isFailure(exit)),
        Effect.ignore,
      ),
    );

    const mutex = redis.synchronizedMutex(chatId, { unlockId });

    yield* mutex.adopt.pipe(Effect.catchTag("MutexLockNotOwnedError", () => mutex.awaitLock));

    const member = yield* db.member
      .findUnique({
        where: { id: memberId, deactivated: false },
        select: { userId: true, organizationId: true },
      })
      .pipe(Effect.andThen(Option.fromNullable));
    const user = { memberId, orgId: member.organizationId, userId: member.userId };

    const { model, reasoningEffortToUse } = yield* validateModelSelection({
      modelProvider,
      userId: user.userId,
      modelId,
      reasoningEffort,
    });
    const fixtureModels = yield* UserModelCredentials.agentFixtureModelsEnabled;
    const personalAvailable = yield* loadConversationPrivacy(chatId).pipe(
      Effect.provideService(CurrentUser, user),
    );
    const sensitiveValues = yield* resolveSensitiveValues({ personalAvailable, user });

    const { outcome, reason, tokensBefore } = yield* compactConversation({
      chatId,
      systemEventId,
      user,
      modelProvider,
      modelId,
      traceEnabled: !(fixtureModels && UserModelCredentials.isFixtureModelId(modelId)),
      sensitiveValues,
      summarize: (messages) =>
        summarizeCompaction({
          source: {
            detached: {
              conversationId: chatId,
              modelProvider,
              model,
              userId: user.userId,
              reasoningEffort: reasoningEffortToUse,
              runtime,
            },
          },
          messages,
        }),
    });

    if (!systemEvent) return;

    yield* analytics.forSubject(user).capture(
      "agent_conversation_compacted",
      {
        conversation_id: chatId,
        system_event_id: systemEventId,
        outcome: yield* Schema.decodeUnknown(
          Schema.Literal("compacted", "abandoned", "already_settled"),
        )(outcome.replace("-", "_")),
        reason,
        tokens_before: tokensBefore,
        trigger: "manual",
        $insert_id: `agent-compaction-${systemEventId}`,
      },
      { timestamp: systemEvent.createdAt },
    );
  }, Effect.scoped),
});
