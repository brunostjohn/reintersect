import type { StoryReadDraft, StoryReadFactsBundle, StoryToolRead } from "#stories/write/loopTypes";
import { Array, Effect, HashMap, Option, Record, Schema } from "effect";
import { loadAgentChatGates, loadCallGates, loadConversationGates } from "#stories/access/gateOf";
import { loadMemoryFacts } from "#stories/write/memory";
import { loadCallSegmentDrafts } from "#stories/write/readCallFacts";
import {
  loadAgentAnswerFacts,
  loadCardFacts,
  loadCircleGates,
  loadDecisionFacts,
  loadMessageFacts,
} from "#stories/write/readFacts";
import { memoryRefs } from "#stories/write/readMemories";
import {
  conversationListRefs,
  decodeRead,
  EMPTY_READ_FACTS,
  searchRefs,
} from "#stories/write/readRecords";
import {
  CallInput,
  callSegmentSeqs,
  circleChatRefs,
  conversationReadRefs,
} from "#stories/write/readThreads";

const ConversationInput = Schema.Struct({ conversationId: Schema.String });

interface SegmentRef {
  readonly callId: string;
  readonly seq: number;
}

interface LoadSegmentsOptions {
  readonly organizationId: string;
  readonly calls: ReadonlyArray<SegmentRef>;
}

const loadSegments = Effect.fn("stories.write.read.segments")(function* ({
  organizationId,
  calls,
}: LoadSegmentsOptions) {
  const byCall = Array.groupBy(calls, ({ callId }) => callId);
  const gates = yield* loadCallGates({ organizationId, ids: Record.keys(byCall) });

  const loaded = yield* Effect.forEach(Record.toEntries(byCall), ([callId, refs]) =>
    Option.match(HashMap.get(gates, callId), {
      onNone: () => Effect.succeed(HashMap.empty<string, StoryReadDraft>()),
      onSome: (gate) =>
        loadCallSegmentDrafts({
          organizationId,
          callId,
          seqs: Array.map(refs, ({ seq }) => seq),
          gate: Option.getOrNull(gate),
        }),
    }),
  );

  return Array.reduce(loaded, HashMap.empty<string, StoryReadDraft>(), (all, more) =>
    HashMap.union(all, more),
  );
});

export interface ReadLoadOptions {
  readonly organizationId: string;
  readonly read: StoryToolRead;
}

export const loadSearchFacts = Effect.fn("stories.write.read.searchFacts")(function* ({
  organizationId,
  read,
}: ReadLoadOptions) {
  const refs = searchRefs(read.output);

  const circles = yield* loadCircleGates({ organizationId, ids: refs.circleIds });
  const messages = yield* loadMessageFacts({ organizationId, ids: refs.messageIds });
  const decisions = yield* loadDecisionFacts({ organizationId, ids: refs.decisionIds });
  const segments = yield* loadSegments({ organizationId, calls: refs.calls });

  return {
    ...EMPTY_READ_FACTS,
    circles,
    messages,
    decisions,
    segments,
  } satisfies StoryReadFactsBundle;
});

export const loadConversationListFacts = Effect.fn("stories.write.read.listFacts")(function* ({
  organizationId,
  read,
}: ReadLoadOptions) {
  const refs = conversationListRefs(read.output);

  const circles = yield* loadCircleGates({ organizationId, ids: refs.circleIds });
  const cards = yield* loadCardFacts({ organizationId, ids: refs.ids });
  const messages = yield* loadMessageFacts({ organizationId, ids: refs.ids });

  return { ...EMPTY_READ_FACTS, circles, cards, messages } satisfies StoryReadFactsBundle;
});

export const loadConversationReadFacts = Effect.fn("stories.write.read.conversationFacts")(
  function* ({ organizationId, read }: ReadLoadOptions) {
    const refs = conversationReadRefs(read.output);

    if (Option.isNone(refs)) return EMPTY_READ_FACTS;

    const { id, kind, messageIds, answerIds, decisionIds } = refs.value;

    if (kind === "agent") {
      const gates = yield* loadAgentChatGates({ organizationId, ids: [id] });
      const container = Option.map(HashMap.get(gates, id), Option.getOrNull);
      const answers = yield* Option.match(container, {
        onNone: () => Effect.succeed(EMPTY_READ_FACTS.answers),
        onSome: (gate) =>
          loadAgentAnswerFacts({ organizationId, chatId: id, gate, ids: answerIds }),
      });

      return { ...EMPTY_READ_FACTS, container, answers } satisfies StoryReadFactsBundle;
    }

    const gates = yield* loadConversationGates({ organizationId, ids: [id] });
    const messages = yield* loadMessageFacts({ organizationId, ids: [id, ...messageIds] });
    const decisions = yield* loadDecisionFacts({ organizationId, ids: decisionIds });
    const cards = yield* loadCardFacts({ organizationId, ids: [id] });

    return {
      ...EMPTY_READ_FACTS,
      container: Option.map(HashMap.get(gates, id), Option.getOrNull),
      messages,
      decisions,
      cards,
    } satisfies StoryReadFactsBundle;
  },
);

export const loadCircleChatFacts = Effect.fn("stories.write.read.circleChatFacts")(function* ({
  organizationId,
  read,
}: ReadLoadOptions) {
  const refs = circleChatRefs(read.output);

  if (Option.isNone(refs)) return EMPTY_READ_FACTS;

  const { circleId, messageIds } = refs.value;
  const circles = yield* loadCircleGates({ organizationId, ids: [circleId] });
  const messages = yield* loadMessageFacts({ organizationId, ids: messageIds });

  return {
    ...EMPTY_READ_FACTS,
    container: HashMap.get(circles, circleId),
    messages,
  } satisfies StoryReadFactsBundle;
});

export const loadCallListFacts = Effect.fn("stories.write.read.callListFacts")(function* ({
  organizationId,
  read,
}: ReadLoadOptions) {
  const conversationId = Option.map(
    decodeRead(ConversationInput)(read.input),
    (input) => input.conversationId,
  );

  if (Option.isNone(conversationId)) return EMPTY_READ_FACTS;

  const gates = yield* loadConversationGates({ organizationId, ids: [conversationId.value] });

  return {
    ...EMPTY_READ_FACTS,
    container: Option.map(HashMap.get(gates, conversationId.value), Option.getOrNull),
  } satisfies StoryReadFactsBundle;
});

export const loadCallFacts = Effect.fn("stories.write.read.callFacts")(function* ({
  organizationId,
  read,
}: ReadLoadOptions) {
  const callId = Option.map(decodeRead(CallInput)(read.input), (input) => input.callId);

  if (Option.isNone(callId)) return EMPTY_READ_FACTS;

  const gates = yield* loadCallGates({ organizationId, ids: [callId.value] });
  const container = Option.map(HashMap.get(gates, callId.value), Option.getOrNull);
  const segments = yield* Option.match(container, {
    onNone: () => Effect.succeed(EMPTY_READ_FACTS.segments),
    onSome: (gate) =>
      loadCallSegmentDrafts({
        organizationId,
        callId: callId.value,
        seqs: callSegmentSeqs(read.output),
        gate,
      }),
  });

  return { ...EMPTY_READ_FACTS, container, segments } satisfies StoryReadFactsBundle;
});

export const loadMemoryReadFacts = Effect.fn("stories.write.read.memoryFacts")(function* ({
  organizationId,
  read,
}: ReadLoadOptions) {
  const memories = yield* loadMemoryFacts({ organizationId, ids: memoryRefs(read.output) });

  return { ...EMPTY_READ_FACTS, memories } satisfies StoryReadFactsBundle;
});
