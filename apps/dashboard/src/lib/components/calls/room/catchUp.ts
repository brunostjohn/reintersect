import type {
  CallCatchUp,
  CallCatchUpLine,
  CallHeadline,
  CallListenerState,
  CallMoment,
  CallMomentKind,
} from "$lib/components/calls/types";
import { Array, Order } from "effect";

export const CATCH_UP_LINE_LIMIT = 5;

export interface CatchUpForOptions {
  readonly moments: readonly CallMoment[];
  readonly headline: CallHeadline | null;
  readonly fromMs: number;
  readonly toMs: number;
  readonly selfMemberId: string;
  readonly listenerStates: readonly CallListenerState[];
}

const KIND_RANK: Record<CallMomentKind, number> = {
  note: 0,
  mention: 1,
  agreement: 2,
  promise: 3,
  request: 4,
};

const ADDRESSED: ReadonlySet<CallMomentKind> = new Set(["mention", "note"]);

const byGroup = Order.mapInput(Order.number, (line: CallCatchUpLine) => KIND_RANK[line.kind]);

const newestFirst = Order.reverse(
  Order.mapInput(Order.number, (line: CallCatchUpLine) => line.atMs),
);

const toLine = (moment: CallMoment, selfMemberId: string): CallCatchUpLine => ({
  id: moment.id,
  kind: moment.kind,
  text: moment.text,
  name: moment.name,
  atMs: moment.atMs,
  seq: moment.seq,
  mine: ADDRESSED.has(moment.kind) && moment.mentionedMemberId === selfMemberId,
});

const isShown = (line: CallCatchUpLine) => line.mine || !ADDRESSED.has(line.kind);

const normalized = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const sameLine = (left: CallCatchUpLine, right: CallCatchUpLine) =>
  left.kind === right.kind && normalized(left.text) === normalized(right.text);

export const catchUpFor = (options: CatchUpForOptions): CallCatchUp => {
  const { moments, headline, fromMs, toMs, selfMemberId, listenerStates } = options;
  const within = Array.filter(moments, ({ atMs }) => atMs >= fromMs && atMs <= toMs);
  const unique = Array.dedupeWith(within, (left, right) => left.id === right.id);
  const lines = Array.filter(
    Array.map(unique, (moment) => toLine(moment, selfMemberId)),
    isShown,
  );
  const distinct = Array.dedupeWith(Array.sort(lines, newestFirst), sameLine);
  const ordered = Array.sort(distinct, Order.combine(byGroup, newestFirst));

  return {
    headline,
    lines: Array.take(ordered, CATCH_UP_LINE_LIMIT),
    listened: Array.some(listenerStates, (state) => state !== "down"),
  };
};
