import type { AgentTaskKind, ConversationType, ModelProvider } from "@reintersect/database";
import type { AgentConversationPurpose } from "@reintersect/effect/schema";
import type { AgentTurnTrigger } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
} from "@reintersect/database/turnState";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Match, Option, Order } from "effect";

export const SILENT_GENERATION_THRESHOLD = Duration.minutes(10);

const WAIT_HOLD_TASK_KINDS: AgentTaskKind[] = ["Monitor", "Subagent"];

interface SweptGeneration {
  readonly conversationId: string;
  readonly streamId: string;
}

interface DeadTurn extends SweptGeneration {
  readonly modelId: string;
  readonly modelProvider: ModelProvider;
  readonly agentKind: ConversationType;
  readonly purpose: AgentConversationPurpose;
  readonly trigger: AgentTurnTrigger;
  readonly requestedAt: Option.Option<Date>;
  readonly subject: { readonly memberId: string; readonly orgId: string; readonly userId: string };
}

const lastTranscriptWrite = Effect.fn("jobs.forceRelease.lastTranscriptWrite")(function* ({
  conversationId,
  streamId,
}: SweptGeneration) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.findUnique({
    where: { id: conversationId },
    select: {
      ...conversationTurnStateSelect,
      conversationType: true,
      assistantMessages: { orderBy: { updatedAt: "desc" }, take: 1, select: { updatedAt: true } },
      tasks: {
        where: { state: "Running", kind: { in: WAIT_HOLD_TASK_KINDS } },
        take: 1,
        select: { id: true },
      },
    },
  });

  return Option.fromNullable(conversation).pipe(
    Option.filter((row) => conversationTurnState(row).ongoingStreamId === streamId),
    Option.filter(({ tasks }) => Array.isEmptyReadonlyArray(tasks)),
    Option.flatMap((row) =>
      Array.match(
        Array.filterMap(
          [
            conversationTurnState(row).generationRequestedAt,
            ...Array.map(row.assistantMessages, ({ updatedAt }) => updatedAt),
          ],
          Option.fromNullable,
        ),
        {
          onEmpty: () => Option.none(),
          onNonEmpty: (writes) =>
            Option.some({
              agentKind: row.conversationType,
              lastWriteAt: Array.max(writes, Order.Date),
            }),
        },
      ),
    ),
  );
});

export const warnSilentGenerations = Effect.fn("jobs.forceRelease.warnSilentGenerations")(
  function* (live: ReadonlyArray<SweptGeneration>) {
    const now = yield* Clock.currentTimeMillis;

    yield* Effect.forEach(
      live,
      ({ conversationId, streamId }) =>
        lastTranscriptWrite({ conversationId, streamId }).pipe(
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.void,
              onSome: ({ agentKind, lastWriteAt }) => {
                const silent = Duration.millis(now - lastWriteAt.getTime());
                const minutes = Math.floor(Duration.toMinutes(silent));

                return Effect.logWarning(
                  `A live agent turn has written nothing for ${minutes} minutes`,
                  { conversationId, streamId, agentKind, minutes },
                ).pipe(
                  Effect.when(() =>
                    Duration.greaterThanOrEqualTo(silent, SILENT_GENERATION_THRESHOLD),
                  ),
                );
              },
            }),
          ),
          logAndIgnoreFailure({
            label: "Failed to check a live agent turn for transcript writes",
            context: { conversationId, streamId },
          }),
        ),
      { concurrency: 4, discard: true },
    );
  },
);

export const loadDeadTurn = Effect.fn("jobs.forceRelease.loadDeadTurn")(function* ({
  conversationId,
  streamId,
}: SweptGeneration) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.findUnique({
    where: { id: conversationId },
    select: {
      ...conversationTurnStateSelect,
      conversationType: true,
      purpose: true,
      modelId: true,
      modelProvider: true,
      organizationId: true,
      member: { select: { id: true, userId: true } },
    },
  });
  const turnState = Option.map(Option.fromNullable(conversation), conversationTurnState);
  const requestedBy = yield* Option.match(
    Option.flatMapNullable(turnState, ({ generationRequestedById }) => generationRequestedById),
    {
      onNone: () => Effect.succeedNone,
      onSome: (memberId) =>
        db.member
          .findUnique({ where: { id: memberId }, select: { id: true, userId: true } })
          .pipe(Effect.map(Option.fromNullable)),
    },
  );
  const queuedClaims = yield* db.memberAgentConversationQueuedMessage.count({
    where: { conversationId, claimId: streamId },
  });
  const continuationClaims = yield* db.memberAgentConversationTask.count({
    where: { conversationId, continuationClaimId: streamId },
  });

  const trigger = Match.value({ queuedClaims, continuationClaims }).pipe(
    Match.withReturnType<AgentTurnTrigger>(),
    Match.when({ queuedClaims: (count) => count > 0 }, () => "queued_message"),
    Match.when({ continuationClaims: (count) => count > 0 }, () => "coding_continuation"),
    Match.orElse(() => "user"),
  );

  return Option.fromNullable(conversation).pipe(
    Option.flatMap((row) =>
      Option.all({
        modelId: Option.fromNullable(row.modelId),
        modelProvider: Option.fromNullable(row.modelProvider),
      }).pipe(
        Option.map(({ modelId, modelProvider }): DeadTurn => {
          const requester = Option.getOrElse(requestedBy, () => row.member);

          return {
            conversationId,
            streamId,
            modelId,
            modelProvider,
            trigger,
            agentKind: row.conversationType,
            purpose: row.purpose,
            requestedAt: Option.flatMapNullable(
              turnState,
              ({ generationRequestedAt }) => generationRequestedAt,
            ),
            subject: {
              memberId: requester.id,
              orgId: row.organizationId,
              userId: requester.userId,
            },
          };
        }),
      ),
    ),
  );
});

export const captureDeadTurnFailure = Effect.fn("jobs.forceRelease.captureDeadTurnFailure")(
  function* (turn: DeadTurn) {
    const analytics = yield* AnalyticsService;

    const failedAt = yield* Clock.currentTimeMillis;

    yield* analytics.forSubject(turn.subject).capture("agent_turn_failed", {
      conversation_id: turn.conversationId,
      stream_id: turn.streamId,
      model_id: turn.modelId,
      model_provider: turn.modelProvider,
      agent_kind: turn.agentKind,
      duration_ms: Option.match(turn.requestedAt, {
        onNone: () => 0,
        onSome: (requestedAt) => Math.max(0, failedAt - requestedAt.getTime()),
      }),
      outcome: "worker_restart",
      conversation_purpose: turn.purpose,
      turn_trigger: turn.trigger,
      $insert_id: `agent-turn-failed-${turn.streamId}`,
    });
  },
);
