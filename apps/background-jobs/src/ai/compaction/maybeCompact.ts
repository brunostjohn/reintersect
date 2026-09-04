import type { LanguageModelUsage, ModelMessage } from "ai";
import type { AgentUIMessage } from "#exports/ai/index";
import { COMPACTION_SYSTEM_EVENT_KIND } from "@reintersect/database";
import { withAiSpan } from "@reintersect/effect/services";
import { redactSecrets } from "@reintersect/effect/utils";
import { Config, Duration, Effect, Option, Ref } from "effect";
import { systemEventToMarkdown } from "#ai/eventsToUiMessages";
import { estimateContextTokens } from "./estimate";
import {
  abandonCompactionEvent,
  beginCompactionEvent,
  completeCompactionEvent,
} from "./persistEvent";

const AGENT_COMPACTION_THRESHOLD = Config.number("AGENT_COMPACTION_THRESHOLD").pipe(
  Config.withDefault(0.8),
);

export const COMPACTION_SUMMARIZE_TIMEOUT = Duration.minutes(2);

export type CompactedMessages = readonly ModelMessage[];

export const makeCompactionState = Ref.make(Option.none<CompactedMessages>());

export interface CompactionPlacement {
  readonly stepNumber: number;
  readonly assistantMessageId?: string;
  readonly beginSegment: Effect.Effect<string>;
  readonly abandonSegment: Effect.Effect<void>;
}

export interface MaybeCompactContextOptions<E, R> {
  readonly state: Ref.Ref<Option.Option<CompactedMessages>>;
  readonly conversationId: string;
  readonly contextWindow?: number;
  readonly sensitiveValues: readonly string[];
  readonly uiMessages: readonly AgentUIMessage[];
  readonly messages: readonly ModelMessage[];
  readonly lastStepUsage?: LanguageModelUsage;
  readonly placement: CompactionPlacement;
  readonly summarize: (messages: readonly ModelMessage[]) => Effect.Effect<string, E, R>;
}

const summaryMessage = (summary: string): ModelMessage => ({
  role: "user",
  content: [
    {
      type: "text",
      text: systemEventToMarkdown({ kind: COMPACTION_SYSTEM_EVENT_KIND, body: summary }),
    },
  ],
});

export const maybeCompactContext = Effect.fn("ai.compaction.maybeCompact")(function* <E, R>(
  options: MaybeCompactContextOptions<E, R>,
) {
  const { state, contextWindow, messages, placement } = options;
  const { stepNumber } = placement;

  const existing = yield* Ref.get(state);

  if (Option.isSome(existing)) {
    return stepNumber === 0 ? existing : Option.none<CompactedMessages>();
  }

  if (contextWindow === undefined) return Option.none<CompactedMessages>();

  const threshold = yield* AGENT_COMPACTION_THRESHOLD;
  const tokensBefore = estimateContextTokens({
    messages,
    uiMessages: options.uiMessages,
    lastStepUsage: options.lastStepUsage,
  });

  if (tokensBefore < contextWindow * threshold) return Option.none<CompactedMessages>();

  const splitsAssistantMessage = stepNumber > 0;
  const abandonSegment = Effect.when(placement.abandonSegment, () => splitsAssistantMessage);
  const checkpointMessageId = splitsAssistantMessage
    ? yield* placement.beginSegment
    : placement.assistantMessageId;

  const begun = yield* beginCompactionEvent({
    conversationId: options.conversationId,
    assistantMessageId: checkpointMessageId,
  });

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

  const summary = yield* options.summarize(messages).pipe(
    Effect.timeout(COMPACTION_SUMMARIZE_TIMEOUT),
    Effect.map((text) => Option.some(redactSecrets(text, options.sensitiveValues))),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Context compaction failed; continuing without it", {
        cause,
        conversationId: options.conversationId,
      }).pipe(Effect.zipRight(abandonQuietly), Effect.as(Option.none<string>())),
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
        compacted: Option.isSome(result),
        summary_chars: Option.match(result, { onNone: () => 0, onSome: (text) => text.length }),
      }),
      properties: { feature: "agent", conversation_id: options.conversationId },
    }),
  );

  if (Option.isNone(summary)) {
    yield* abandonSegment;

    return Option.none<CompactedMessages>();
  }

  yield* completeCompactionEvent({
    systemEventId: begun.value.systemEventId,
    startedAtMs: begun.value.startedAtMs,
    summary: summary.value,
    tokensBefore,
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Failed to complete the compaction event; keeping the in-run summary", {
        cause,
        conversationId: options.conversationId,
      }).pipe(Effect.zipRight(abandonQuietly)),
    ),
  );

  const replacement: CompactedMessages = [summaryMessage(summary.value)];

  yield* Ref.set(state, Option.some(replacement));

  return Option.some(replacement);
});
