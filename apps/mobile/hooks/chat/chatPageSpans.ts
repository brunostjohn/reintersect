import type { ResultType } from "@reintersect/database/zero";
import type { ChatChainDirection } from "./types";
import { Array, Option } from "effect";
import { growthThreshold } from "./chatPages";

export type ChatPageRole = "older" | "newer" | "head" | "pivot";

export interface ChatPageRef {
  readonly id: string;
  readonly role: ChatPageRole;
  readonly parent: string | null;
  readonly anchor: string | null;
}

export interface ChatPageSpan<TRow> {
  readonly ref: ChatPageRef;
  readonly rows: readonly TRow[];
  readonly resultType: ResultType;
  readonly frozen: boolean;
}

export interface ChatPageEdge<TRow> {
  readonly ref: ChatPageRef;
  readonly row: TRow;
}

interface SpansOptions<TRow> {
  readonly spans: readonly ChatPageSpan<TRow>[];
  readonly limit: number;
}

interface ChainEdgeOptions<TRow> extends SpansOptions<TRow> {
  readonly direction: ChatChainDirection;
}

interface KeyedSpansOptions<TRow> extends SpansOptions<TRow> {
  readonly keyOf: (row: TRow) => string;
}

export const ascendingRows = <TRow>(role: ChatPageRole, rows: readonly TRow[]) =>
  role === "older" || role === "head" ? Array.reverse(rows) : rows;

const isShortComplete = <TRow>(span: ChatPageSpan<TRow>, limit: number) =>
  span.resultType === "complete" && span.rows.length < limit;

const outerRow = <TRow>(span: ChatPageSpan<TRow>, direction: ChatChainDirection) =>
  Option.fromNullable(direction === "older" ? span.rows[0] : span.rows.at(-1));

const hasKey = <TRow>(span: ChatPageSpan<TRow>, key: string, keyOf: (row: TRow) => string) =>
  span.rows.some((row) => keyOf(row) === key);

const minimumRows = (role: ChatPageRole, direction: ChatChainDirection, limit: number) => {
  if (role === "pivot") return 1;
  if (role === "head") return direction === "older" ? limit : Number.POSITIVE_INFINITY;

  return role === direction ? growthThreshold(direction, limit) : 1;
};

export const spansStartProven = <TRow>({ spans, limit }: SpansOptions<TRow>) => {
  const [first] = spans;

  return (
    first !== undefined &&
    (first.ref.role === "older" || first.ref.role === "head") &&
    isShortComplete(first, limit)
  );
};

export const spansEndProven = <TRow>({ spans, limit }: SpansOptions<TRow>) => {
  if (spans.at(-1)?.ref.role === "head") return true;

  const tail = Array.takeWhile(Array.reverse(spans), ({ ref }) => ref.role === "newer");
  return tail.some((span) => !span.frozen && isShortComplete(span, limit));
};

export const chainEdge = <TRow>({ spans, limit, direction }: ChainEdgeOptions<TRow>) => {
  const span = direction === "older" ? spans[0] : spans.at(-1);
  if (span === undefined) return Option.none<ChatPageEdge<TRow>>();
  if (span.rows.length < minimumRows(span.ref.role, direction, limit)) {
    return Option.none<ChatPageEdge<TRow>>();
  }

  return Option.map(outerRow(span, direction), (row) => ({ ref: span.ref, row }));
};

export const staleAnchors = <TRow>({
  spans,
  keyOf,
}: Omit<KeyedSpansOptions<TRow>, "limit">): readonly ChatPageEdge<TRow>[] =>
  Array.filterMap(spans, ({ ref }): Option.Option<ChatPageEdge<TRow>> => {
    const parent = spans.find((span) => span.ref.id === ref.parent);
    if (ref.anchor === null || parent === undefined || parent.ref.role === "head") {
      return Option.none();
    }
    if (parent.frozen || parent.resultType !== "complete") return Option.none();
    if (hasKey(parent, ref.anchor, keyOf)) return Option.none();

    return Option.map(outerRow(parent, ref.role === "older" ? "older" : "newer"), (row) => ({
      ref,
      row,
    }));
  });

export const bridgeEdge = <TRow>({ spans, limit, keyOf }: KeyedSpansOptions<TRow>) => {
  const head = spans.at(-1);
  const previous = spans.at(-2);
  if (head?.ref.role !== "head" || previous === undefined) return Option.none<ChatPageEdge<TRow>>();
  if (head.rows.length < limit) return Option.none<ChatPageEdge<TRow>>();
  if (previous.ref.role === "newer" && previous.rows.length < limit) {
    return Option.none<ChatPageEdge<TRow>>();
  }

  const newest = previous.rows.at(-1);
  const [oldest] = head.rows;
  if (newest === undefined || oldest === undefined) return Option.none<ChatPageEdge<TRow>>();

  const { parent, anchor } = previous.ref;
  const holdsAnchor = parent === head.ref.id && anchor !== null && hasKey(head, anchor, keyOf);
  const touches =
    holdsAnchor || hasKey(head, keyOf(newest), keyOf) || hasKey(previous, keyOf(oldest), keyOf);
  return touches
    ? Option.none<ChatPageEdge<TRow>>()
    : Option.some<ChatPageEdge<TRow>>({ ref: previous.ref, row: newest });
};
