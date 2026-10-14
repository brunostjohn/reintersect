import type { MessageLabel } from "#rules/index";
import type { CircleScript, LabelChange, LabelEntry, SimulationConfig } from "./types.ts";
import { Array, Duration, Option, Order, pipe, Record } from "effect";
import { INLINE_REPLY_NEW_OVERRIDE, SMALLTALK } from "#contract/index";

export interface Proposal {
  readonly conversation: string;
  readonly confidence: number;
  readonly provisional: boolean;
  readonly opensNew: boolean;
}

export interface FrozenOptions {
  readonly arrivedAtMs: number;
  readonly nowMs: number;
  readonly config: SimulationConfig;
}

export const isFrozen = ({ arrivedAtMs, nowMs, config }: FrozenOptions) =>
  nowMs - arrivedAtMs >= Duration.toMillis(config.freezeAfter);

export const isUnsettled = (entry: Option.Option<LabelEntry>) =>
  Option.match(entry, {
    onNone: () => true,
    onSome: ({ conversation, provisional, pinned }) =>
      !pinned && (provisional || Option.isNone(conversation)),
  });

export interface HysteresisOptions {
  readonly current: LabelEntry;
  readonly proposal: Proposal;
  readonly config: SimulationConfig;
}

export const acceptsProposal = ({ current, proposal, config }: HysteresisOptions) => {
  if (current.pinned) return false;
  if (current.overridable && !Option.contains(current.conversation, proposal.conversation)) {
    return proposal.opensNew && proposal.confidence >= INLINE_REPLY_NEW_OVERRIDE;
  }
  if (Option.contains(current.conversation, proposal.conversation)) {
    return (
      proposal.confidence > current.confidence || (current.provisional && !proposal.provisional)
    );
  }
  if (Option.isNone(current.conversation)) return true;

  return (
    proposal.confidence >= current.confidence + config.hysteresisMargin &&
    proposal.confidence >= config.hysteresisMinimum
  );
};

export const requestLabels = (labels: ReadonlyMap<string, LabelEntry>) =>
  new Map(
    Array.filterMap(Array.fromIterable(labels), ([id, entry]) =>
      Option.map(
        entry.conversation,
        (conversation) =>
          [
            id,
            { conversation, confidence: entry.confidence, provisional: entry.provisional },
          ] as readonly [string, MessageLabel],
      ),
    ),
  );

const byCountThenId = Order.combine(
  Order.reverse(Order.mapInput(Order.number, ([, count]: readonly [string, number]) => count)),
  Order.mapInput(Order.string, ([id]: readonly [string, number]) => id),
);

const topCount = <A extends string>(values: ReadonlyArray<A>) =>
  pipe(
    Array.groupBy(values, (value) => value),
    Record.map((members) => members.length),
    Record.toEntries,
    Array.sort(byCountThenId),
    Array.head,
    Option.map(([value]) => value),
  );

export const goldIndex = (circle: CircleScript, labels: ReadonlyMap<string, LabelEntry>) => {
  const pairs = Array.filterMap(Array.fromIterable(labels), ([id, entry]) =>
    Option.all([entry.conversation, Option.fromNullable(circle.gold.get(id))]),
  );
  const goldByConversation = Record.map(
    Array.groupBy(pairs, ([conversation]) => conversation),
    (members) => topCount(Array.map(members, ([, gold]) => gold)),
  );
  const conversationByGold = Record.map(
    Array.groupBy(
      Array.filter(pairs, ([conversation]) => conversation !== SMALLTALK),
      ([, gold]) => gold,
    ),
    (members) => topCount(Array.map(members, ([conversation]) => conversation)),
  );

  return {
    majorityGold: (conversation: string) =>
      Option.flatten(Record.get(goldByConversation, conversation)),
    predictedFor: (goldKey: string) =>
      Option.getOrElse(
        Option.flatten(Record.get(conversationByGold, goldKey)),
        () => `p:${goldKey}`,
      ),
  };
};

export interface ChangeOptions {
  readonly messageId: string;
  readonly atMs: number;
  readonly source: LabelChange["source"];
  readonly entry: LabelEntry;
  readonly origin: string;
}

export const changeOf = ({
  messageId,
  atMs,
  source,
  entry,
  origin,
}: ChangeOptions): LabelChange => ({
  messageId,
  atMs,
  source,
  conversation: entry.conversation,
  confidence: entry.confidence,
  provisional: entry.provisional,
  origin,
  batchId: Option.none(),
  batchPosition: Option.none(),
  inBatchRef: Option.none(),
});
