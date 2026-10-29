import type { ConversationMemorySource } from "#memory/conversationSource";
import type { MemoryRouteConversation, MemoryRouteResolution } from "#memory/route";
import type {
  MemoryConversationEvent,
  MemoryConversationOwner,
  MemoryConversationRouting,
} from "#memory/types";
import { Effect, Option } from "effect";
import { IMMEDIATE_RESCHEDULE_MS, NOTHING_EXTRACTED } from "#memory/extractionOutcome";
import { OPENROUTER_ROUTE, resolveConversationMemoryRoute } from "#memory/route";
import { runMemoryExtraction } from "#memory/runExtraction";
import { MemoryScheduling } from "#memory/scheduling";

interface SkipUnwritableWindowOptions<E, R> {
  readonly advanceCursor: Effect.Effect<void, E, R>;
  readonly conversationId: string;
  readonly eventsRemain: boolean;
}

export const skipUnwritableWindow = Effect.fn("memory.extractConversationWindow.skipUnwritable")(
  function* <E, R>({
    advanceCursor,
    conversationId,
    eventsRemain,
  }: SkipUnwritableWindowOptions<E, R>) {
    yield* Effect.logInfo(
      "Skipped memory extraction: no memory scope fits every reader of this shared chat",
      { conversationId },
    );
    yield* advanceCursor;

    return { ...NOTHING_EXTRACTED, eventsRemain, skipped: "no_shared_scope" };
  },
);

interface ExtractWindowSourceOptions<E, R> {
  readonly advanceCursor: Effect.Effect<void, E, R>;
  readonly built: ConversationMemorySource;
  readonly conversation: MemoryRouteConversation;
  readonly cutoff: Date | undefined;
  readonly events: ReadonlyArray<MemoryConversationEvent>;
  readonly eventsRemain: boolean;
  readonly now: Date;
  readonly owner: MemoryConversationOwner;
  readonly routing: MemoryConversationRouting;
  readonly sortPath: string;
  readonly truncated: boolean;
}

export const extractWindowSource = Effect.fn("memory.extractConversationWindow.source")(function* <
  E,
  R,
>({
  advanceCursor,
  built,
  conversation,
  cutoff,
  events,
  eventsRemain,
  now,
  owner,
  routing,
  sortPath,
  truncated,
}: ExtractWindowSourceOptions<E, R>) {
  const memoryScheduling = yield* MemoryScheduling;

  const routed = yield* Effect.if(routing === "member_subscription", {
    onTrue: () => resolveConversationMemoryRoute({ conversation, events, owner }),
    onFalse: () =>
      Effect.succeedSome<MemoryRouteResolution>({
        route: OPENROUTER_ROUTE,
        fallbackReason: "routing_disabled",
      }),
  });

  if (Option.isNone(routed)) {
    yield* Effect.logInfo("Skipped memory extraction for a fixture model turn", {
      conversationId: conversation.id,
    });

    return NOTHING_EXTRACTED;
  }

  const counters = yield* runMemoryExtraction({
    advanceCursor,
    analytics: {
      codingConversation: built.repositoryCount > 0,
      conversationId: conversation.id,
      insertId: `memory-extracted-agent_conversation-${conversation.id}-${sortPath}`,
      sourceKind: "agentConversation",
      toolEvidenceChars: built.evidenceChars,
      toolEvidenceParts: built.evidenceParts,
      trigger: "turn",
      windowTruncated: truncated,
    },
    now,
    organizationId: conversation.organizationId,
    owner: Option.some(owner),
    route: routed.value.route,
    routeFallbackReason: routed.value.fallbackReason,
    scopeKeys: Option.getOrUndefined(built.writableScopeKeys),
    source: built.source,
  });

  yield* memoryScheduling
    .rescheduleConversationExtraction({
      conversationId: conversation.id,
      delayMs: IMMEDIATE_RESCHEDULE_MS,
    })
    .pipe(
      Effect.when(() => cutoff === undefined && eventsRemain && routing === "member_subscription"),
    );

  return { counters, eventsRemain };
});
