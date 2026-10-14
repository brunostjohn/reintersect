import type { ConversationCard } from "#contract/index";
import type { Placement } from "#rules/index";
import type {
  BatchLog,
  CircleScript,
  CircleState,
  LabelChange,
  LabelEntry,
  PassResult,
  PlacementRequest,
  SimulationConfig,
} from "./types.ts";
import { Array, HashSet, Option } from "effect";
import { newConversationKey, SMALLTALK } from "#contract/index";
import { acceptsProposal, goldIndex } from "./labels.ts";

export interface Applied {
  readonly labels: ReadonlyMap<string, LabelEntry>;
  readonly changes: ReadonlyArray<LabelChange>;
  readonly fresh: ReadonlyMap<string, string>;
  readonly counter: number;
  readonly ignored: number;
}

export interface ApplyResultOptions {
  readonly circle: CircleScript;
  readonly state: CircleState;
  readonly request: PlacementRequest;
  readonly result: PassResult;
  readonly config: SimulationConfig;
}

const resolveConversation = (applied: Applied, conversation: string) => {
  if (Option.isNone(newConversationKey(conversation))) {
    return { conversation, fresh: false, applied } as const;
  }

  return Option.match(Option.fromNullable(applied.fresh.get(conversation)), {
    onSome: (id) => ({ conversation: id, fresh: true, applied }) as const,
    onNone: () => {
      const id = `c${applied.counter}`;

      return {
        conversation: id,
        fresh: true,
        applied: {
          ...applied,
          counter: applied.counter + 1,
          fresh: new Map([...applied.fresh, [conversation, id]]),
        },
      } as const;
    },
  });
};

interface ChangeForOptions {
  readonly request: PlacementRequest;
  readonly placement: Placement;
  readonly entry: LabelEntry;
}

const changeFor = ({ request, placement, entry }: ChangeForOptions): LabelChange => ({
  messageId: placement.messageId,
  atMs: request.atMs,
  source: request.pass,
  conversation: entry.conversation,
  confidence: entry.confidence,
  provisional: entry.provisional,
  origin: placement.source,
  batchId: Option.some(
    Option.match(placement.batch, {
      onNone: () => request.batchId,
      onSome: ({ batchId }) => batchId,
    }),
  ),
  batchPosition: Option.flatMap(placement.batch, ({ position }) => position),
  inBatchRef: Option.flatMap(placement.batch, ({ inBatchRef }) => inBatchRef),
});

export const applyResult = ({ circle, state, request, result, config }: ApplyResultOptions) => {
  const targets = HashSet.fromIterable(Array.map(request.targets, ({ id }) => id));
  const known = HashSet.fromIterable([
    SMALLTALK,
    ...Array.map(request.cards, ({ id }) => id),
    ...Array.map(Array.fromIterable(request.labels.values()), ({ conversation }) => conversation),
  ]);
  const initial: Applied = {
    labels: state.labels,
    changes: [],
    fresh: new Map(),
    counter: state.counter,
    ignored: 0,
  };

  return Array.reduce(result.placements, initial, (applied, placement) => {
    if (!HashSet.has(targets, placement.messageId)) {
      return { ...applied, ignored: applied.ignored + 1 };
    }

    const resolved = resolveConversation(applied, placement.conversation);
    const next = resolved.applied;

    if (!(resolved.fresh || HashSet.has(known, resolved.conversation))) {
      return { ...next, ignored: next.ignored + 1 };
    }

    const proposal = {
      conversation: resolved.conversation,
      confidence: placement.confidence,
      provisional: placement.provisional,
      opensNew: resolved.fresh,
    };
    const accepted = Option.match(Option.fromNullable(next.labels.get(placement.messageId)), {
      onNone: () => true,
      onSome: (current) => acceptsProposal({ current, proposal, config }),
    });

    if (!accepted) return next;

    const entry: LabelEntry = {
      conversation: Option.some(resolved.conversation),
      confidence: placement.confidence,
      provisional: placement.provisional,
      pinned: placement.pinned,
      overridable: placement.overridable,
      arrivedAtMs: circle.arrivals.get(placement.messageId) ?? request.atMs,
    };

    return {
      ...next,
      labels: new Map([...next.labels, [placement.messageId, entry]]),
      changes: [...next.changes, changeFor({ request, placement, entry })],
    };
  });
};

export interface LogBatchOptions {
  readonly circle: CircleScript;
  readonly state: CircleState;
  readonly request: PlacementRequest;
  readonly dormant: ReadonlyArray<ConversationCard>;
  readonly dormantSearch: boolean;
  readonly result: PassResult;
  readonly ignored: number;
}

export const logBatch = ({
  circle,
  state,
  request,
  dormant,
  dormantSearch,
  result,
  ignored,
}: LogBatchOptions): BatchLog => {
  const index = goldIndex(circle, state.labels);

  return {
    batchId: request.batchId,
    circleId: request.circleId,
    pass: request.pass,
    atMs: request.atMs,
    targetIds: Array.map(request.targets, ({ id }) => id),
    candidates: Array.map(request.cards, (card) => ({
      id: card.id,
      source: card.candidateSource,
      retrievalRank: Option.fromNullable(card.retrievalRank),
      gold: index.majorityGold(card.id),
    })),
    dormantGold: Array.dedupe(
      Array.getSomes(Array.map(dormant, ({ id }) => index.majorityGold(id))),
    ),
    dormantSearch,
    escalated: result.escalated,
    ignored,
  };
};
