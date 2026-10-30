import type { ConversationCard } from "@reintersect/chat-structuring/contract";
import type {
  BatchLog,
  CircleScript,
  LabelChange,
  LabelEntry,
  PassTimes,
  PlacementRequest,
} from "@reintersect/chat-structuring/simulate";
import type {
  BackfillAnswer,
  BackfillPass,
  CircleBackfill,
} from "#evals/structuring/backfill/types";
import { cardTitleViolations, newConversationKey } from "@reintersect/chat-structuring/contract";
import { goldIndex } from "@reintersect/chat-structuring/simulate";
import { Array, HashSet, Option } from "effect";
import { currentStateOf, decideMove } from "#circleChat/place/hysteresis";

export const NO_PASSES: PassTimes = {
  place: Option.none(),
  batch: Option.none(),
  recheck: Option.none(),
};

export interface ApplyAnswerOptions {
  readonly circle: CircleScript;
  readonly state: CircleBackfill;
  readonly request: PlacementRequest;
  readonly answer: BackfillAnswer;
  readonly atMs: number;
}

export const applyAnswer = ({ circle, state, request, answer, atMs }: ApplyAnswerOptions) => {
  const targets = HashSet.fromIterable(Array.map(request.targets, ({ id }) => id));
  const hints = new Map(
    Array.map(answer.newConversations, ({ key, titleHint }) => [key, titleHint] as const),
  );
  const decisions = new Map(
    Array.filterMap(answer.result.placements, (placement) =>
      Option.map(
        Array.findFirst(request.targets, ({ id }) => id === placement.messageId),
        (message) =>
          [
            placement.messageId,
            decideMove({
              current: currentStateOf(request, message),
              placement,
              nowMs: request.atMs,
            }),
          ] as const,
      ),
    ),
  );

  return Array.reduce(answer.result.placements, state, (applied, placement) => {
    if (!HashSet.has(targets, placement.messageId)) {
      return { ...applied, violations: applied.violations + 1 };
    }
    if (decisions.get(placement.messageId) === "hold") return applied;

    const key = newConversationKey(placement.conversation);
    const conversation = Option.match(key, {
      onNone: () => placement.conversation,
      onSome: (minted) => `${request.batchId}/${minted}`,
    });
    const title = Option.flatMap(key, (minted) =>
      Option.filter(
        Option.fromNullable(hints.get(minted)),
        (hint) => hint !== "" && !Array.isNonEmptyReadonlyArray(cardTitleViolations(hint)),
      ),
    );
    const entry: LabelEntry = {
      conversation: Option.some(conversation),
      confidence: placement.confidence,
      provisional: placement.provisional,
      pinned: false,
      overridable: placement.overridable,
      arrivedAtMs: circle.arrivals.get(placement.messageId) ?? atMs,
    };
    const change: LabelChange = {
      messageId: placement.messageId,
      atMs,
      source: request.pass,
      conversation: entry.conversation,
      confidence: entry.confidence,
      provisional: entry.provisional,
      origin: placement.source,
      batchId: Option.some(request.batchId),
      batchPosition: Option.flatMap(placement.batch, ({ position }) => position),
      inBatchRef: Option.flatMap(placement.batch, ({ inBatchRef }) => inBatchRef),
    };

    return {
      ...applied,
      labels: new Map([...applied.labels, [placement.messageId, entry]]),
      titles: Option.match(
        Option.filter(title, () => !applied.titles.has(conversation)),
        {
          onNone: () => applied.titles,
          onSome: (text) => new Map([...applied.titles, [conversation, text]]),
        },
      ),
      changes: [...applied.changes, change],
    };
  });
};

export interface MarkPassOptions {
  readonly passTimes: ReadonlyMap<string, PassTimes>;
  readonly ids: ReadonlyArray<string>;
  readonly pass: BackfillPass;
  readonly atMs: number;
}

export const markPass = ({ passTimes, ids, pass, atMs }: MarkPassOptions) =>
  new Map([
    ...passTimes,
    ...Array.map(ids, (id) => {
      const times = passTimes.get(id) ?? NO_PASSES;
      const marked: PassTimes =
        pass === "place"
          ? { ...times, place: Option.orElse(times.place, () => Option.some(atMs)) }
          : { ...times, recheck: Option.orElse(times.recheck, () => Option.some(atMs)) };

      return [id, marked] as const;
    }),
  ]);

export interface BatchLogOptions {
  readonly circle: CircleScript;
  readonly labels: ReadonlyMap<string, LabelEntry>;
  readonly request: PlacementRequest;
  readonly dormant: ReadonlyArray<ConversationCard>;
  readonly answer: BackfillAnswer;
  readonly ignored: number;
  readonly atMs: number;
}

export const batchLog = ({
  circle,
  labels,
  request,
  dormant,
  answer,
  ignored,
  atMs,
}: BatchLogOptions): BatchLog => {
  const index = goldIndex(circle, labels);

  return {
    batchId: request.batchId,
    circleId: request.circleId,
    pass: request.pass,
    atMs,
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
    dormantSearch: true,
    escalated: answer.result.escalated,
    ignored,
  };
};
