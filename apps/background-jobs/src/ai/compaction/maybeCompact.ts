import type { AgentCompactionAbandonReason } from "@reintersect/effect/services";
import type { LanguageModelUsage, ModelMessage } from "ai";
import type { AgentTaskSnapshot } from "#ai/tools/coding/schemas";
import type { AgentUIMessage } from "#exports/ai/index";
import { COMPACTION_SYSTEM_EVENT_KIND, ConversationType } from "@reintersect/database";
import { AnalyticsService, withAiSpan } from "@reintersect/effect/services";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Cause, Config, Effect, Either, Option, Ref } from "effect";
import { systemEventToMarkdown } from "#ai/eventsToUiMessages";
import { agentTaskSnapshots } from "#exports/services/agentTasks";
import { abandonReasonOf } from "./abandonReason";
import { estimateContextTokens } from "./estimate";
import {
  abandonCompactionEvent,
  beginCompactionEvent,
  completeCompactionEvent,
  keepCompactionEventAlive,
} from "./persistEvent";
import { renderCompactionBody } from "./render";
import { loadRetainedUserMessages } from "./retainedUserMessages";
import { hasUnansweredToolCall } from "./unansweredToolCalls";

const AGENT_COMPACTION_THRESHOLD = Config.number("AGENT_COMPACTION_THRESHOLD").pipe(
  Config.withDefault(0.8),
);

export type CompactedMessages = readonly ModelMessage[];

export type CompactionRunState =
  | { readonly _tag: "untried" }
  | {
      readonly _tag: "compacted";
      readonly replacement: CompactedMessages;
      readonly rearmed: boolean;
    }
  | { readonly _tag: "failed" };

export const makeCompactionState = Ref.make<CompactionRunState>({ _tag: "untried" });

export interface CompactionPlacement {
  readonly stepNumber: number;
  readonly assistantMessageId?: string;
  readonly beginSegment: Effect.Effect<string>;
  readonly abandonSegment: Effect.Effect<void>;
}

export interface MaybeCompactContextOptions<E, R> {
  readonly state: Ref.Ref<CompactionRunState>;
  readonly conversationId: string;
  readonly contextWindow?: number;
  readonly sensitiveValues: readonly string[];
  readonly attributeSenders: boolean;
  readonly codingEnabled: boolean;
  readonly user: { readonly memberId: string; readonly orgId: string; readonly userId: string };
  readonly uiMessages: readonly AgentUIMessage[];
  readonly messages: readonly ModelMessage[];
  readonly lastStepUsage?: LanguageModelUsage;
  readonly placement: CompactionPlacement;
  readonly summarize: (messages: readonly ModelMessage[]) => Effect.Effect<string, E, R>;
}

interface CompactionCheckpoint {
  readonly summary: string;
  readonly retainedUserMessages: readonly string[];
}

type CompactionAttempt = Either.Either<CompactionCheckpoint, AgentCompactionAbandonReason>;

interface RetainedForCheckpointOptions {
  readonly conversationId: string;
  readonly sortPath: string;
  readonly attributeSenders: boolean;
  readonly codingEnabled: boolean;
  readonly sensitiveValues: readonly string[];
}

const summaryMessage = (body: string): ModelMessage => ({
  role: "user",
  content: [
    {
      type: "text",
      text: systemEventToMarkdown({ kind: COMPACTION_SYSTEM_EVENT_KIND, body }),
    },
  ],
});

const retainedForCheckpoint = ({
  conversationId,
  sortPath,
  attributeSenders,
  codingEnabled,
  sensitiveValues,
}: RetainedForCheckpointOptions) =>
  loadRetainedUserMessages({
    conversationId,
    beforeSortPath: sortPath,
    attributeSenders,
    codingEnabled,
  }).pipe(
    Effect.map(Array.map((text) => redactSecrets(text, sensitiveValues))),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Failed to retain the earlier user messages for the checkpoint", {
        cause,
        conversationId,
      }).pipe(Effect.as<readonly string[]>([])),
    ),
  );

export const maybeCompactContext = Effect.fn("ai.compaction.maybeCompact")(function* <E, R>(
  options: MaybeCompactContextOptions<E, R>,
) {
  const analytics = yield* AnalyticsService;

  const { state, contextWindow, messages, placement } = options;
  const { stepNumber } = placement;

  const existing = yield* Ref.get(state);

  if (existing._tag === "failed") return Option.none<CompactedMessages>();
  if (existing._tag === "compacted" && stepNumber === 0) return Option.some(existing.replacement);
  if (contextWindow === undefined) return Option.none<CompactedMessages>();

  const threshold = yield* AGENT_COMPACTION_THRESHOLD;
  const tokensBefore = estimateContextTokens({
    messages,
    uiMessages: options.uiMessages,
    lastStepUsage: options.lastStepUsage,
  });

  if (tokensBefore < contextWindow * threshold) {
    yield* Ref.update(state, (current) =>
      current._tag === "compacted" ? { ...current, rearmed: true } : current,
    );

    return Option.none<CompactedMessages>();
  }
  if (existing._tag === "compacted" && !existing.rearmed) return Option.none<CompactedMessages>();
  if (hasUnansweredToolCall(messages)) return Option.none<CompactedMessages>();

  const splitsAssistantMessage = stepNumber > 0;
  const abandonSegment = Effect.when(placement.abandonSegment, () => splitsAssistantMessage);
  const checkpointMessageId = splitsAssistantMessage
    ? yield* placement.beginSegment
    : placement.assistantMessageId;

  const settleInterrupted = Ref.set<CompactionRunState>(state, { _tag: "failed" });

  const begun = yield* beginCompactionEvent({
    conversationId: options.conversationId,
    assistantMessageId: checkpointMessageId,
  }).pipe(Effect.onError(() => settleInterrupted));

  if (Option.isNone(begun)) {
    yield* abandonSegment;

    return Option.none<CompactedMessages>();
  }

  yield* Effect.logInfo("Compacting agent context", {
    conversationId: options.conversationId,
    tokensBefore,
    contextWindow,
    stepNumber,
  });

  const abandonQuietly = abandonCompactionEvent({
    conversationId: options.conversationId,
    systemEventId: begun.value.systemEventId,
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Failed to abandon the pending compaction event", {
        cause,
        conversationId: options.conversationId,
      }),
    ),
  );
  const captureOutcome = (
    outcome: "compacted" | "abandoned",
    reason?: AgentCompactionAbandonReason,
  ) =>
    analytics
      .forSubject(options.user)
      .capture(
        "agent_conversation_compacted",
        {
          conversation_id: options.conversationId,
          agent_kind: ConversationType.reintersect,
          system_event_id: begun.value.systemEventId,
          outcome,
          reason,
          tokens_before: tokensBefore,
          trigger: "automatic",
          $insert_id: `agent-compaction-${begun.value.systemEventId}`,
        },
        { timestamp: new Date(begun.value.startedAtMs) },
      )
      .pipe(
        Effect.catchAllCause((cause) =>
          Effect.logWarning("Failed to capture the compaction outcome", {
            cause,
            conversationId: options.conversationId,
          }),
        ),
      );

  const checkpoint = yield* keepCompactionEventAlive(begun.value.systemEventId).pipe(
    Effect.forkScoped,
    Effect.zipRight(options.summarize(messages)),
    Effect.scoped,
    Effect.flatMap((text) =>
      Effect.map(
        retainedForCheckpoint({
          conversationId: options.conversationId,
          sortPath: begun.value.sortPath,
          attributeSenders: options.attributeSenders,
          codingEnabled: options.codingEnabled,
          sensitiveValues: options.sensitiveValues,
        }),
        (retainedUserMessages): CompactionAttempt =>
          Either.right({
            summary: redactSecrets(text, options.sensitiveValues),
            retainedUserMessages,
          }),
      ),
    ),
    Effect.catchAllCause((cause) =>
      Effect.if(Cause.isInterruptedOnly(cause), {
        onTrue: () => Effect.failCause(cause),
        onFalse: () =>
          Effect.logWarning("Context compaction failed; continuing without it", {
            cause,
            conversationId: options.conversationId,
          }).pipe(
            Effect.zipRight(abandonQuietly),
            Effect.as<CompactionAttempt>(Either.left(abandonReasonOf(cause))),
          ),
      }),
    ),
    withAiSpan({
      name: "compact_context",
      input: {
        conversation_id: options.conversationId,
        step: stepNumber,
        tokens_before: tokensBefore,
        context_window: contextWindow,
        threshold,
        messages: messages.length,
      },
      output: (result) => ({
        compacted: Either.isRight(result),
        summary_chars: Either.match(result, {
          onLeft: () => 0,
          onRight: ({ summary }) => summary.length,
        }),
        retained_messages: Either.match(result, {
          onLeft: () => 0,
          onRight: ({ retainedUserMessages }) => retainedUserMessages.length,
        }),
      }),
      properties: { feature: "agent", conversation_id: options.conversationId },
    }),
    Effect.onInterrupt(() =>
      settleInterrupted.pipe(
        Effect.zipRight(abandonQuietly),
        Effect.zipRight(captureOutcome("abandoned", "interrupted")),
      ),
    ),
  );

  if (Either.isLeft(checkpoint)) {
    yield* Ref.set<CompactionRunState>(state, { _tag: "failed" });
    yield* captureOutcome("abandoned", checkpoint.left);
    yield* abandonSegment;

    return Option.none<CompactedMessages>();
  }

  const completed = yield* completeCompactionEvent({
    systemEventId: begun.value.systemEventId,
    startedAtMs: begun.value.startedAtMs,
    summary: checkpoint.right.summary,
    tokensBefore,
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Failed to complete the compaction event; keeping the in-run summary", {
        cause,
        conversationId: options.conversationId,
      }).pipe(Effect.zipRight(abandonQuietly), Effect.as(false)),
    ),
  );

  yield* Effect.if(completed, {
    onTrue: () => captureOutcome("compacted"),
    onFalse: () => captureOutcome("abandoned", "checkpoint_lost"),
  });

  const runningTasks = yield* agentTaskSnapshots({
    conversationId: options.conversationId,
    states: ["Running"],
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Failed to load the running tasks for the checkpoint", {
        cause,
        conversationId: options.conversationId,
      }).pipe(Effect.as(Array.empty<AgentTaskSnapshot>())),
    ),
  );
  const replacement: CompactedMessages = [
    summaryMessage(renderCompactionBody({ ...checkpoint.right, runningTasks })),
  ];

  yield* Ref.set<CompactionRunState>(state, { _tag: "compacted", replacement, rearmed: false });

  return Option.some(replacement);
});
