import type { ChatUnreadConfig, UnreadRange } from "./types";
import { Array, Option, pipe } from "effect";

type UnreadMatcher<TRow> = Pick<ChatUnreadConfig<TRow, unknown>, "positionOf" | "isOwn">;

interface FirstUnreadOptions<TRow> extends UnreadMatcher<TRow> {
  rows: readonly TRow[];
  range: UnreadRange | null | undefined;
  keyOf: (row: TRow) => string;
}

export const findFirstUnreadKey = <TRow>({
  rows,
  range,
  positionOf,
  isOwn,
  keyOf,
}: FirstUnreadOptions<TRow>) => {
  if (range === null || range === undefined) return null;

  return pipe(
    Array.findFirst(rows, (row) => {
      const position = positionOf(row);
      return position > range.after && position <= range.through && !isOwn(row);
    }),
    Option.map(keyOf),
    Option.getOrNull,
  );
};

interface UnreadPrecedesOptions<TRow> {
  rows: readonly TRow[];
  range: UnreadRange | null | undefined;
  positionOf: (row: TRow) => string;
  startProven: boolean;
}

export const unreadPrecedesRows = <TRow>({
  rows,
  range,
  positionOf,
  startProven,
}: UnreadPrecedesOptions<TRow>) => {
  if (range === null || range === undefined || startProven) return false;

  const [oldest] = rows;
  return oldest === undefined || positionOf(oldest) > range.after;
};

type MaybeRange = UnreadRange | null | undefined;

export const sameUnreadRange = (first: MaybeRange, second: MaybeRange) =>
  first === second ||
  (first !== null &&
    first !== undefined &&
    second !== null &&
    second !== undefined &&
    first.after === second.after &&
    first.through === second.through);

export const movesUnreadAnchor = (previous: UnreadRange | null, next: UnreadRange | null) =>
  (previous?.after ?? null) !== (next?.after ?? null);
