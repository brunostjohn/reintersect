import type { StoryGate } from "@reintersect/effect/schema/stories";
import type { Node } from "@tiptap/pm/model";
import type { TextAnchor } from "#isomorphic/anchor/schema.ts";
import type { TextRange } from "#isomorphic/anchor/textAnchor.ts";
import type {
  StoryBlockLocation,
  StoryPassageGateRun,
  StoryPassageMatch,
  StoryPassageSpan,
  StoryPassageText,
} from "./types.ts";
import { StoryGateSchema } from "@reintersect/effect/schema/stories";
import { Array, HashMap, Option, Order, pipe, Schema } from "effect";
import { contextScore, exactRanges } from "#isomorphic/anchor/occurrences.ts";
import { projectAnchorText } from "#isomorphic/anchor/projectAnchorText.ts";
import { resolveTextAnchor } from "#isomorphic/anchor/resolveTextAnchor.ts";
import { createTextAnchor } from "#isomorphic/anchor/textAnchor.ts";
import { STORY_BLOCK_ID_ATTR, STORY_GATE_MARK, STORY_NODE } from "./attrs.ts";

interface PassageGateRunOptions {
  readonly block: Node;
  readonly from: number;
  readonly to: number;
}

interface GateRunState {
  readonly closed: ReadonlyArray<StoryPassageGateRun>;
  readonly open: Option.Option<StoryPassageGateRun>;
}

const NO_RUNS: GateRunState = { closed: [], open: Option.none() };

const HIDDEN_ANCHOR_TYPES: ReadonlyArray<string> = [
  STORY_NODE.hiddenInline,
  STORY_NODE.hiddenBlock,
];

const projectedLength = (node: Node) => projectAnchorText(node.toJSON()).length;

const projectsChildren = (node: Node) =>
  !node.isText && node.childCount > 0 && projectedLength(node) > 0;

const childPositions = (parent: Node, contentStart: number) =>
  Array.zipWith(
    parent.children,
    Array.scan(parent.children, contentStart, (pos, child) => pos + child.nodeSize),
    (node, pos) => ({ node, pos }),
  );

const spansWithin = (
  parent: Node,
  origin: Pick<StoryPassageSpan, "pos" | "start">,
): ReadonlyArray<StoryPassageSpan> =>
  Array.flatten(
    Array.mapAccum(childPositions(parent, origin.pos + 1), origin.start, (start, { node, pos }) => {
      const span = { node, pos, start, end: start + projectedLength(node) };

      return [span.end, projectsChildren(node) ? spansWithin(node, span) : [span]];
    })[1],
  );

const leafOffset = (span: StoryPassageSpan, pos: number) =>
  pos > span.pos ? span.end : span.start;

const segmentOf = (span: StoryPassageSpan, range: TextRange) =>
  span.node.isText
    ? {
        from: span.pos + Math.max(range.start, span.start) - span.start,
        to: span.pos + Math.min(range.end, span.end) - span.start,
      }
    : { from: span.pos, to: span.pos + span.node.nodeSize };

const storyBlocksWithin = (parent: Node, contentStart: number): ReadonlyArray<StoryBlockLocation> =>
  Array.flatMap(childPositions(parent, contentStart), (located) =>
    located.node.isTextblock || located.node.isLeaf
      ? [located]
      : [located, ...storyBlocksWithin(located.node, located.pos + 1)],
  );

const isHiddenAnchor = (span: StoryPassageSpan) =>
  HIDDEN_ANCHOR_TYPES.includes(span.node.type.name);

const spanGate = (span: StoryPassageSpan): Option.Option<StoryGate | null> =>
  Option.match(
    Array.findFirst(span.node.marks, (mark) => mark.type.name === STORY_GATE_MARK),
    {
      onNone: () => Option.some(null),
      onSome: (mark) => Schema.decodeUnknownOption(StoryGateSchema)(mark.attrs.gate),
    },
  );

const closeRuns = ({ closed, open }: GateRunState) => Array.appendAll(closed, Option.toArray(open));

const appendRun = (state: GateRunState, next: StoryPassageGateRun) =>
  Option.match(
    Option.filter(state.open, ({ gate }) => gate === next.gate),
    {
      onSome: (open) => ({ ...state, open: Option.some({ ...open, end: next.end }) }),
      onNone: () => ({ closed: closeRuns(state), open: Option.some(next) }),
    },
  );

const extendRuns = (state: GateRunState, span: StoryPassageSpan) => {
  if (span.end === span.start && !isHiddenAnchor(span)) return state;

  return Option.match(
    Option.filter(spanGate(span), () => !isHiddenAnchor(span)),
    {
      onNone: () => ({ closed: closeRuns(state), open: Option.none() }),
      onSome: (gate) => appendRun(state, { start: span.start, end: span.end, gate }),
    },
  );
};

const gateRuns = (spans: ReadonlyArray<StoryPassageSpan>) =>
  closeRuns(Array.reduce(spans, NO_RUNS, extendRuns));

export const storyBlockId = (node: Node) =>
  Schema.decodeUnknownOption(Schema.NonEmptyString)(node.attrs[STORY_BLOCK_ID_ATTR]);

export const storyBlocksById = (doc: Node) =>
  HashMap.fromIterable(
    Array.filterMap(storyBlocksWithin(doc, 0), (located) =>
      Option.map(storyBlockId(located.node), (blockId) => [blockId, located] as const),
    ),
  );

export const storyPassageText = (block: Node) => ({
  text: projectAnchorText(block.toJSON()),
  spans: projectsChildren(block) ? spansWithin(block, { pos: 0, start: 0 }) : [],
});

export const storyPassageOffset = (spans: ReadonlyArray<StoryPassageSpan>, pos: number) =>
  pipe(
    Array.findLast(spans, (span) => span.pos <= pos),
    Option.match({
      onNone: () => 0,
      onSome: (span) =>
        span.node.isText
          ? span.start + Math.min(pos - span.pos, span.end - span.start)
          : leafOffset(span, pos),
    }),
  );

export const storyPassageSegments = (spans: ReadonlyArray<StoryPassageSpan>, range: TextRange) =>
  Array.filterMap(spans, (span) =>
    pipe(
      Option.liftPredicate(
        span,
        ({ start, end }) => end > start && end > range.start && start < range.end,
      ),
      Option.map((visible) => segmentOf(visible, range)),
    ),
  );

export const passageGateRunAround = (spans: ReadonlyArray<StoryPassageSpan>, range: TextRange) =>
  pipe(
    Option.liftPredicate(range, ({ start, end }) => end > start),
    Option.flatMap(({ start, end }) =>
      Array.findFirst(gateRuns(spans), (run) => run.start <= start && end <= run.end),
    ),
  );

export const passageGateRun = ({ block, from, to }: PassageGateRunOptions) =>
  Option.map(
    passageGateRunAround(storyPassageText(block).spans, { start: from, end: to }),
    ({ gate }) => gate,
  );

interface StoryPassageAnchorOptions {
  readonly blockId: string;
  readonly text: string;
  readonly run: StoryPassageGateRun;
  readonly range: TextRange;
}

export const storyPassageAnchor = ({ blockId, text, run, range }: StoryPassageAnchorOptions) => ({
  blockId,
  ...createTextAnchor({
    text: text.slice(run.start, run.end),
    start: range.start - run.start,
    end: range.end - run.start,
  }),
});

const PASSAGE_CONTEXT_MATCH = 2;

const storyPassageMatches = (passage: StoryPassageText, anchor: TextAnchor) =>
  Array.filterMap(exactRanges(passage.text, anchor), (range) =>
    Option.map(passageGateRunAround(passage.spans, range), (run): StoryPassageMatch => {
      const relative = { start: range.start - run.start, end: range.end - run.start };

      return {
        range,
        run,
        offset: relative.start,
        context: contextScore(passage.text.slice(run.start, run.end), anchor, relative),
      };
    }),
  );

const onlyMatch = (matches: ReadonlyArray<StoryPassageMatch>) =>
  Option.filter(Array.head(matches), () => matches.length === 1);

const offsetDistance =
  (anchor: TextAnchor) =>
  ({ offset }: StoryPassageMatch) =>
    Math.abs(offset - anchor.start);

const uniquelyNearestMatch = (anchor: TextAnchor, matches: ReadonlyArray<StoryPassageMatch>) => {
  const distance = offsetDistance(anchor);
  const sorted = Array.sort(matches, Order.mapInput(Order.number, distance));

  return Option.filter(Array.head(sorted), (nearest) =>
    Option.match(Array.get(sorted, 1), {
      onNone: () => true,
      onSome: (runnerUp) => distance(runnerUp) !== distance(nearest),
    }),
  );
};

export const canonicalStoryPassage = (passage: StoryPassageText, anchor: TextAnchor) => {
  const matches = storyPassageMatches(passage, anchor);
  const contextual = Array.filter(matches, ({ context }) => context === PASSAGE_CONTEXT_MATCH);
  const candidates = Array.isNonEmptyReadonlyArray(contextual) ? contextual : matches;

  return pipe(
    onlyMatch(matches),
    Option.orElse(() => onlyMatch(Array.filter(matches, ({ offset }) => offset === anchor.start))),
    Option.orElse(() => onlyMatch(contextual)),
    Option.orElse(() => uniquelyNearestMatch(anchor, candidates)),
  );
};

export const resolveStoryPassageRange = (passage: StoryPassageText, anchor: TextAnchor) =>
  pipe(
    Array.sort(
      storyPassageMatches(passage, anchor),
      Order.combine(
        Order.mapInput(Order.number, offsetDistance(anchor)),
        Order.mapInput(Order.reverse(Order.number), ({ context }: StoryPassageMatch) => context),
      ),
    ),
    Array.head,
    Option.map(({ range }) => range),
    Option.orElse(() => Option.fromNullable(resolveTextAnchor({ text: passage.text, anchor }))),
  );
