import type {
  CallCatchUp,
  CallCatchUpLine,
  CallHeadline,
  CallListenerState,
  CallLiveItem,
} from "$lib/components/calls/types";
import { Array, Match, Order } from "effect";

export const CATCH_UP_LINE_LIMIT = 5;

export interface CatchUpForOptions {
  readonly items: readonly CallLiveItem[];
  readonly headline: CallHeadline | null;
  readonly fromMs: number;
  readonly toMs: number;
  readonly selfMemberId: string;
  readonly listenerStates: readonly CallListenerState[];
}

const lineGroup = ({ kind, mine }: CallCatchUpLine) => {
  if (kind === "note") return 0;

  return mine ? 1 : 2;
};

const byGroup = Order.mapInput(Order.number, lineGroup);

const newestFirst = Order.reverse(
  Order.mapInput(Order.number, (line: CallCatchUpLine) => line.atMs),
);

const isShown = (item: CallLiveItem, selfMemberId: string) =>
  item.status === "open" && (item.kind !== "note" || item.addresseeMemberId === selfMemberId);

const lineName = (item: CallLiveItem) =>
  Match.value(item.kind).pipe(
    Match.whenOr("action", "ask", () => item.ownerName ?? item.speakerName),
    Match.orElse(() => item.speakerName),
  );

const toLine = (item: CallLiveItem, selfMemberId: string): CallCatchUpLine => ({
  id: item.id,
  kind: item.kind,
  text: item.text,
  name: lineName(item),
  atMs: item.atMs,
  seq: item.seq,
  mine: item.kind === "note" || item.ownerMemberId === selfMemberId,
});

const normalized = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const sameLine = (left: CallCatchUpLine, right: CallCatchUpLine) =>
  left.kind === right.kind && normalized(left.text) === normalized(right.text);

export const catchUpFor = (options: CatchUpForOptions): CallCatchUp => {
  const { items, headline, fromMs, toMs, selfMemberId, listenerStates } = options;
  const within = Array.filter(
    items,
    (item) => item.atMs >= fromMs && item.atMs <= toMs && isShown(item, selfMemberId),
  );
  const unique = Array.dedupeWith(within, (left, right) => left.id === right.id);
  const lines = Array.map(unique, (item) => toLine(item, selfMemberId));
  const distinct = Array.dedupeWith(Array.sort(lines, newestFirst), sameLine);
  const ordered = Array.sort(distinct, Order.combine(byGroup, newestFirst));

  return {
    headline,
    lines: Array.take(ordered, CATCH_UP_LINE_LIMIT),
    listened: Array.some(listenerStates, (state) => state !== "down"),
  };
};
