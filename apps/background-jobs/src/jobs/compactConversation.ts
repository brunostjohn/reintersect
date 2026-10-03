import type { LayersProvidedByMainLive } from "#layers";
import { PrismaService } from "@reintersect/database";
import {
  ConversationTypeSchema,
  ModelProviderSchema,
  ReasoningEffort,
} from "@reintersect/effect/schema";
import {
  AnalyticsService,
  CurrentUser,
  RedisClientService,
  UserModelCredentials,
  validateModelSelection,
} from "@reintersect/effect/services";
import { Effect, Exit, Match, Option, Schema } from "effect";
import {
  abandonCompactionEvent,
  compactConversation,
  keepCompactionEventAlive,
  summarizeCompaction,
} from "#ai/compaction/index";
import { compactHarnessConversation } from "#ai/harness/harnessCompaction";
import { openSelectedHarnessTurn } from "#ai/harness/harnessTurnOpener";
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
    conversationType: ConversationTypeSchema,
    modelProvider: ModelProviderSchema,
    modelId: Schema.String,
    reasoningEffort: Schema.optional(ReasoningEffort),
    unlockId: Schema.String,
  }),
  run: Effect.fn("jobs.compactConversation")(function* ({
    chatId,
    memberId,
    systemEventId,
    conversationType,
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
        select: { createdAt: true, conversation: { select: { conversationType: true } } },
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
                  agent_kind: systemEvent.conversation.conversationType,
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

    yield* keepCompactionEventAlive(systemEventId).pipe(Effect.forkScoped);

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
    const compacted = yield* Match.value(conversationType).pipe(
      Match.when("reintersect", () =>
        Effect.gen(function* () {
          const fixtureModels = yield* UserModelCredentials.agentFixtureModelsEnabled;
          const personalAvailable = yield* loadConversationPrivacy(chatId).pipe(
            Effect.provideService(CurrentUser, user),
          );
          const sensitiveValues = yield* resolveSensitiveValues({ personalAvailable, user });

          return yield* compactConversation({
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
          }).pipe(Effect.map(Option.some));
        }),
      ),
      Match.orElse((kind) =>
        compactHarnessConversation({
          conversationId: chatId,
          systemEventId,
          user,
          kind,
          modelId,
          reasoningEffort: reasoningEffortToUse,
          openTurn: openSelectedHarnessTurn,
        }),
      ),
    );

    if (!systemEvent || Option.isNone(compacted)) return;

    const { outcome, reason, tokensBefore } = compacted.value;

    yield* analytics.forSubject(user).capture(
      "agent_conversation_compacted",
      {
        conversation_id: chatId,
        agent_kind: systemEvent.conversation.conversationType,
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
