import type { MemberChatMessageKind } from "@reintersect/database/zero";
import { DM_MOVE_MESSAGES_MAX, DM_MOVE_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { Array, Option, pipe, String } from "effect";

export interface MoveCandidate {
  readonly id: string;
  readonly movable: boolean;
}

interface MoveRangeOptions {
  readonly order: ReadonlyArray<MoveCandidate>;
  readonly anchorId: string;
  readonly focusId: string;
  readonly max?: number;
}

export interface MoveRange {
  readonly ids: ReadonlyArray<string>;
  readonly capped: boolean;
}

export const isMovableDmMessage = ({ kind }: { readonly kind: MemberChatMessageKind }) =>
  kind === "message";

export const moveRange = ({
  order,
  anchorId,
  focusId,
  max = DM_MOVE_MESSAGES_MAX,
}: MoveRangeOptions): Option.Option<MoveRange> =>
  pipe(
    Option.all({
      anchor: Array.findFirstIndex(order, ({ id }) => id === anchorId),
      focus: Array.findFirstIndex(order, ({ id }) => id === focusId),
    }),
    Option.map(({ anchor, focus }) => {
      const between = order.slice(Math.min(anchor, focus), Math.max(anchor, focus) + 1);
      const ids = Array.filterMap(between, ({ id, movable }) =>
        movable ? Option.some(id) : Option.none(),
      );

      return {
        ids: focus < anchor ? Array.takeRight(ids, max) : Array.take(ids, max),
        capped: ids.length > max,
      };
    }),
    Option.filter(({ ids }) => Array.isNonEmptyReadonlyArray(ids)),
  );

const TITLE_ELLIPSIS = "…";

const clipToLength = (text: string, max: number) => {
  const characters = Array.fromIterable(text);
  const ends = Array.drop(
    Array.scan(characters, 0, (length, character) => length + character.length),
    1,
  );

  return Array.join(Array.take(characters, Array.takeWhile(ends, (end) => end <= max).length), "");
};

export const defaultMoveTitle = (text: string, max = DM_MOVE_TITLE_MAX_LENGTH) => {
  const line = String.trim(Array.headNonEmpty(String.split(String.trim(text), "\n")));
  if (line.length <= max) return line;

  const clipped = clipToLength(line, max - TITLE_ELLIPSIS.length);
  const lastSpace = clipped.lastIndexOf(" ");
  const words = lastSpace > max / 2 ? clipped.slice(0, lastSpace) : clipped;

  return `${String.trimEnd(words)}${TITLE_ELLIPSIS}`;
};
