import type { ModelProvider } from "@reintersect/database";
import type { ModelMessage } from "ai";
import { COMPACTION_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { CompactionSystemEventDataSchema } from "@reintersect/effect/schema";
import { AiObservability, withAiSpan } from "@reintersect/effect/services";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Effect, Option, Schema } from "effect";
import { eventsToModelMessages } from "#ai/eventsToModelMessages";
import { deleteStalePendingCompactions, latestCompactionCheckpoint } from "./checkpoint";
import { estimateContextTokens } from "./estimate";
import { COMPACTION_SUMMARIZE_TIMEOUT } from "./maybeCompact";
import { abandonCompactionEvent, completeCompactionEvent } from "./persistEvent";
import { hasUnansweredToolCall } from "./unansweredToolCalls";

const AGENT_FEATURE = "agent";

export interface CompactConversationOptions<E, R> {
  readonly chatId: string;
  readonly systemEventId: string;
  readonly user: { readonly memberId: string; readonly orgId: string; readonly userId: string };
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
  readonly traceEnabled: boolean;
  readonly sensitiveValues: readonly string[];
  readonly summarize: (messages: readonly ModelMessage[]) => Effect.Effect<string, E, R>;
}

export type CompactConversationOutcome = "already-settled" | "abandoned" | "compacted";

export interface CompactConversationResult {
  readonly outcome: CompactConversationOutcome;
  readonly tokensBefore?: number;
}

const loadPendingCompaction = Effect.fn("ai.compaction.loadPending")(function* (
  chatId: string,
  systemEventId: string,
) {
  const db = yield* PrismaService;

  const systemEvent = yield* db.memberAgentConversationSystemEvent
    .findUnique({
      where: { id: systemEventId, conversationId: chatId, kind: COMPACTION_SYSTEM_EVENT_KIND },
      select: { id: true, data: true, createdAt: true, event: { select: { sortPath: true } } },
    })
    .pipe(Effect.map(Option.fromNullable));

  return Option.filter(systemEvent, (found) =>
    Option.exists(
      Schema.decodeUnknownOption(CompactionSystemEventDataSchema)(found.data),
      (data) => data.status === "pending",
    ),
  ).pipe(
    Option.flatMap((found) =>
      Option.map(Option.fromNullable(found.event), (event) => ({
        startedAtMs: found.createdAt.getTime(),
        sortPath: event.sortPath,
      })),
    ),
  );
});

const loadCompactionWindow = Effect.fn("ai.compaction.loadWindow")(function* (
  chatId: string,
  sortPath: string,
) {
  const db = yield* PrismaService;

  const checkpoint = yield* latestCompactionCheckpoint(chatId, { before: sortPath });

  return yield* db.memberAgentConversationEvent.findMany({
    where: {
      conversationId: chatId,
      sortPath: {
        lt: sortPath,
        ...Option.match(checkpoint, {
          onNone: () => ({}),
          onSome: (found) => ({ gte: found.sortPath }),
        }),
      },
    },
    orderBy: [{ sortPath: "asc" }, { id: "asc" }],
    include: {
      userMessage: {
        include: { author: { select: { user: { select: { firstName: true, lastName: true } } } } },
      },
      assistantMessage: true,
      systemEvent: true,
    },
  });
});

export const compactConversation = Effect.fn("ai.compaction.compactConversation")(function* <E, R>(
  options: CompactConversationOptions<E, R>,
) {
  const db = yield* PrismaService;
  const observability = yield* AiObservability;

  const { chatId, systemEventId, user, sensitiveValues } = options;

  const pending = yield* loadPendingCompaction(chatId, systemEventId);

  if (Option.isNone(pending)) {
    return { outcome: "already-settled" } satisfies CompactConversationResult;
  }

  yield* deleteStalePendingCompactions(chatId, { except: systemEventId });

  const chat = yield* db.memberAgentConversation
    .findUnique({
      where: { id: chatId },
      select: { id: true, memberId: true, organizationId: true, hasMultipleParticipants: true },
    })
    .pipe(Effect.andThen(Option.fromNullable));

  const abandon = (tokens?: number) =>
    abandonCompactionEvent({ conversationId: chatId, systemEventId }).pipe(
      Effect.as({ outcome: "abandoned", tokensBefore: tokens } satisfies CompactConversationResult),
    );

  const events = yield* loadCompactionWindow(chatId, pending.value.sortPath);
  const hasTranscript = Array.some(
    events,
    (event) => event.userMessageId !== null || event.assistantMessageId !== null,
  );

  if (!hasTranscript) {
    yield* Effect.logInfo("Nothing to compact since the last checkpoint", { chatId });

    return yield* abandon();
  }

  const { uiMessages, modelMessages, cancelled } = yield* eventsToModelMessages({ chat, events });

  if (cancelled.length > 0 || hasUnansweredToolCall(modelMessages)) {
    yield* Effect.logInfo("Refusing to compact over an unanswered tool call", { chatId });

    return yield* abandon();
  }

  const tokensBefore = estimateContextTokens({ messages: modelMessages, uiMessages });
  const properties = {
    feature: AGENT_FEATURE,
    conversation_id: chatId,
    member_id: user.memberId,
    workspace_id: user.orgId,
    model_provider: options.modelProvider,
    model_id: options.modelId,
    compaction_trigger: "manual",
  };

  const summary = yield* options.summarize(modelMessages).pipe(
    Effect.timeout(COMPACTION_SUMMARIZE_TIMEOUT),
    Effect.map((text) => Option.some(redactSecrets(text, sensitiveValues))),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Manual context compaction failed", { cause, chatId }).pipe(
        Effect.as(Option.none<string>()),
      ),
    ),
    withAiSpan({
      name: "compact_context",
      input: {
        conversation_id: chatId,
        trigger: "manual",
        tokens_before: tokensBefore,
        messages: modelMessages.length,
      },
      output: (result) => ({
        compacted: Option.isSome(result),
        summary_chars: Option.match(result, { onNone: () => 0, onSome: (text) => text.length }),
      }),
      properties: { feature: AGENT_FEATURE, conversation_id: chatId },
    }),
    observability.withTrace({
      name: "compact_conversation",
      traceId: systemEventId,
      sessionId: chatId,
      distinctId: user.userId,
      groups: { organization: user.orgId },
      enabled: options.traceEnabled,
      input: { conversation_id: chatId, tokens_before: tokensBefore },
      properties,
    }),
  );

  if (Option.isNone(summary)) return yield* abandon(tokensBefore);

  const completed = yield* completeCompactionEvent({
    systemEventId,
    startedAtMs: pending.value.startedAtMs,
    summary: summary.value,
    tokensBefore,
  });

  if (!completed) {
    yield* Effect.logWarning("The pending compaction event vanished before completion", {
      chatId,
    });

    return { outcome: "abandoned", tokensBefore } satisfies CompactConversationResult;
  }

  return { outcome: "compacted", tokensBefore } satisfies CompactConversationResult;
});
