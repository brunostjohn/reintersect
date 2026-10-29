import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Match, Option, pipe } from "effect";

const HARD_BREAK = "hardBreak";

const BREAK_TEXT = "\n";

const BLANK = /^\s*$/u;

type HiddenRange = readonly [number, number];

interface Span {
  readonly node: StoryNodeJson;
  readonly start: number;
  readonly end: number;
}

interface FrozenText {
  readonly text: string;
  readonly spans: ReadonlyArray<Span>;
}

interface Cursor {
  readonly at: number;
  readonly ranges: ReadonlyArray<HiddenRange>;
}

const appendText = (pieces: Array.NonEmptyReadonlyArray<string>, text: string) =>
  Array.append(Array.initNonEmpty(pieces), `${Array.lastNonEmpty(pieces)}${text}`);

const visiblePieces = (visible: StoryNodeJson) =>
  Array.reduce(
    visible.content ?? [],
    Option.some<Array.NonEmptyReadonlyArray<string>>([""]),
    (pieces, child) =>
      Option.flatMap(pieces, (current) =>
        Match.value(child.type).pipe(
          Match.withReturnType<Option.Option<Array.NonEmptyReadonlyArray<string>>>(),
          Match.when(STORY_NODE.hiddenInline, () => Option.some(Array.append(current, ""))),
          Match.when("text", () => Option.some(appendText(current, child.text ?? ""))),
          Match.when(HARD_BREAK, () => Option.some(appendText(current, BREAK_TEXT))),
          Match.orElse(() => Option.none()),
        ),
      ),
  );

const spanText = (node: StoryNodeJson) =>
  Match.value(node.type).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.when("text", () => Option.some(node.text ?? "")),
    Match.when(HARD_BREAK, () => Option.some(BREAK_TEXT)),
    Match.orElse(() => Option.none()),
  );

const frozenText = (frozen: StoryNodeJson) => {
  const children = frozen.content ?? [];

  return Option.map(Option.all(Array.map(children, spanText)), (texts): FrozenText => {
    const starts = Array.scan(texts, 0, (start, text) => start + text.length);

    return {
      text: Array.join(texts, ""),
      spans: Array.zipWith(
        children,
        Array.zip(starts, Array.drop(starts, 1)),
        (node, [start, end]) => ({
          node,
          start,
          end,
        }),
      ),
    };
  });
};

const hiddenRanges = (text: string, pieces: Array.NonEmptyReadonlyArray<string>) => {
  const first = Array.headNonEmpty(pieces);
  const last = Array.lastNonEmpty(pieces);
  const middle = Array.filter(
    Array.drop(Array.initNonEmpty(pieces), 1),
    (piece) => piece.length > 0,
  );
  const tail = text.length - last.length;
  const anchored = text.startsWith(first) && text.endsWith(last) && tail >= first.length;

  if (!anchored) return Option.none();

  return Option.map(
    Array.reduce(middle, Option.some<Cursor>({ at: first.length, ranges: [] }), (cursor, piece) =>
      Option.flatMap(cursor, ({ at, ranges }) => {
        const found = text.indexOf(piece, at);
        const again = text.indexOf(piece, found + 1);
        const fits = found >= 0 && found + piece.length <= tail;
        const ambiguous = again >= 0 && again + piece.length <= tail;

        return fits && !ambiguous
          ? Option.some({ at: found + piece.length, ranges: [...ranges, [at, found] as const] })
          : Option.none();
      }),
    ),
    ({ at, ranges }) => Array.filter([...ranges, [at, tail] as const], ([from, to]) => from < to),
  );
};

const keptParts = ({ start, end }: Span, ranges: ReadonlyArray<HiddenRange>) => {
  const cuts = Array.filterMap(ranges, ([from, to]) =>
    Option.liftPredicate(
      [Math.max(from, start), Math.min(to, end)] as const,
      ([cutFrom, cutTo]) => cutFrom < cutTo,
    ),
  );
  const edges = [start, ...Array.flatMap(cuts, ([cutFrom, cutTo]) => [cutFrom, cutTo]), end];

  return Array.filterMap(Array.chunksOf(edges, 2), (pair) =>
    pipe(
      Option.all([Array.get(pair, 0), Array.get(pair, 1)]),
      Option.filter(([from, to]) => from < to),
    ),
  );
};

const excised = (span: Span, ranges: ReadonlyArray<HiddenRange>) =>
  Array.map(
    keptParts(span, ranges),
    ([from, to]): StoryNodeJson =>
      span.node.type === "text"
        ? { ...span.node, text: (span.node.text ?? "").slice(from - span.start, to - span.start) }
        : span.node,
  );

const isBlank = (node: StoryNodeJson) => node.type !== "text" || BLANK.test(node.text ?? "");

export interface NarrowTextblockOptions {
  readonly frozen: StoryNodeJson;
  readonly visible: StoryNodeJson;
}

export const narrowTextblock = ({ frozen, visible }: NarrowTextblockOptions) => {
  if (!Array.some(visible.content ?? [], ({ type }) => type === STORY_NODE.hiddenInline)) {
    return Option.some(frozen);
  }

  return pipe(
    Option.all({ pieces: visiblePieces(visible), shown: frozenText(frozen) }),
    Option.flatMap(({ pieces, shown }) =>
      Option.map(hiddenRanges(shown.text, pieces), (ranges) => ({ ranges, shown })),
    ),
    Option.flatMap(({ ranges, shown }) => {
      if (!Array.isNonEmptyReadonlyArray(ranges)) return Option.some<StoryNodeJson>(frozen);

      const content = Array.flatMap(shown.spans, (span) => excised(span, ranges));

      return Array.every(content, isBlank)
        ? Option.none()
        : Option.some<StoryNodeJson>({ ...frozen, content });
    }),
  );
};
