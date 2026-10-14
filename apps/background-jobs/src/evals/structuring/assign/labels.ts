import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { MessageTimeline } from "@reintersect/chat-structuring/simulate";
import { SMALLTALK } from "@reintersect/chat-structuring/contract";
import { isEventKind, scriptMessages } from "@reintersect/chat-structuring/script";
import { Array, HashSet, Option, Order, pipe, Record } from "effect";

export const labelAt = (timeline: MessageTimeline, atMs: number) =>
  pipe(
    Array.findLast(timeline.changes, (change) => change.atMs <= atMs),
    Option.flatMap(({ conversation }) => conversation),
  );

export const finalLabel = (timeline: MessageTimeline) =>
  labelAt(timeline, Number.POSITIVE_INFINITY);

export interface Snapshots {
  readonly arrival: number;
  readonly batch: number;
  readonly recheck: number;
}

export const snapshotsOf = ({ passes, arrivedAtMs }: MessageTimeline): Snapshots => {
  const arrival = Option.getOrElse(passes.place, () => arrivedAtMs);
  const batch = Option.getOrElse(passes.batch, () => arrival);

  return { arrival, batch, recheck: Option.getOrElse(passes.recheck, () => batch) };
};

export const deletedIds = (script: ChatScript) =>
  HashSet.fromIterable(
    Array.map(Array.filter(script.events, isEventKind("delete")), ({ messageId }) => messageId),
  );

export const goldAt = (script: ChatScript) => {
  const merges = Array.filterMap(Array.filter(script.events, isEventKind("correction")), (event) =>
    event.correction.action === "merge"
      ? Option.some({
          atMs: event.atMs,
          from: event.correction.conversation,
          into: event.correction.into,
        })
      : Option.none(),
  );
  const gold = new Map(
    Array.map(scriptMessages(script), ({ id, gold: key }) => [id, key] as const),
  );

  return (messageId: string, atMs: number) =>
    Array.reduce(
      Array.filter(merges, (merge) => merge.atMs <= atMs),
      gold.get(messageId) ?? SMALLTALK,
      (key, { from, into }) => (key === from ? into : key),
    );
};

const byCountDescending = Order.reverse(
  Order.mapInput(Order.number, ([, count]: readonly [string, number]) => count),
);

export const greedyMapping = (pairs: ReadonlyArray<readonly [string, string]>) =>
  pipe(
    Array.groupBy(pairs, ([predicted, gold]) => `${predicted}\u0000${gold}`),
    Record.map((members) => members.length),
    Record.toEntries,
    Array.sort(byCountDescending),
    Array.reduce(
      { mapping: new Map<string, string>(), used: HashSet.empty<string>() },
      (state, [pair]) => {
        const [predicted = "", gold = ""] = pair.split("\u0000");

        if (state.mapping.has(predicted) || HashSet.has(state.used, gold)) return state;

        return {
          mapping: new Map([...state.mapping, [predicted, gold]]),
          used: HashSet.add(state.used, gold),
        };
      },
    ),
    ({ mapping }) => mapping,
  );

export const correctUnder =
  (mapping: ReadonlyMap<string, string>) => (label: Option.Option<string>, gold: string) =>
    Option.exists(label, (conversation) =>
      conversation === SMALLTALK ? gold === SMALLTALK : mapping.get(conversation) === gold,
    );
