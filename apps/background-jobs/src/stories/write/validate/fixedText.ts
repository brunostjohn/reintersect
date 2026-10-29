import type { StoryOp } from "#stories/write/contract";
import type { FixedBlockText } from "#stories/write/fixedText";
import type { StoryOpAt, StoryPassContext } from "#stories/write/types";
import { Array, Equivalence, Match, Option } from "effect";
import { STORY_NOW_MAX_PARAGRAPHS } from "#stories/write/contract";
import {
  fixedBlockText,
  fixedTextBlocks,
  paragraphLabels,
  sectionHoldsFixedText,
} from "#stories/write/fixedText";
import { markerLabels, markerLabelsOf, markerToken } from "#stories/write/markedText";
import { storyOpSentences } from "#stories/write/ops";
import { replacedByRewriteNow } from "#stories/write/simulate";
import { opProblem } from "./problem.ts";

type OpOf<Kind extends StoryOp["kind"]> = Extract<StoryOp, { readonly kind: Kind }>;

const NO_MARKERS = `write no marker such as ${markerToken(1)} here, because only an op that rewrites a block <fixed_text> lists keeps markers.`;

const SPLIT_MARKERS =
  "write the markers of each block together in one paragraph, and the markers of different blocks in different paragraphs.";

const sameLabels = Array.getEquivalence(Equivalence.number);

const blockList = (held: ReadonlyArray<FixedBlockText>) =>
  Array.join(
    Array.map(held, ({ block }) => block.blockId),
    ", ",
  );

const opLabels = (op: StoryOp) =>
  markerLabels(
    Array.join(
      Array.map(storyOpSentences(op), ({ text }) => text),
      " ",
    ),
  );

const noMarkers = (op: StoryOp) =>
  Array.isNonEmptyReadonlyArray(opLabels(op)) ? [NO_MARKERS] : [];

const keepProblems = (op: StoryOp, expected: ReadonlyArray<number>) =>
  sameLabels(opLabels(op), expected)
    ? []
    : [
        `keep ${Array.join(Array.map(expected, markerToken), ", ")} in your sentences, each exactly once and in this order, and write no other marker.`,
      ];

const reviseProblems = (ctx: StoryPassContext, op: OpOf<"ReviseBlock">) =>
  Option.match(fixedBlockText(ctx, op.blockId), {
    onSome: ({ marked }) => [
      ...(op.paragraphs.length === 1
        ? []
        : [`${op.blockId} holds text you can't change, so revise it as exactly one paragraph.`]),
      ...keepProblems(op, markerLabelsOf(marked)),
    ],
    onNone: () => [
      ...(sectionHoldsFixedText(ctx, op.blockId)
        ? [`${op.blockId} holds text you can't change, so leave it as it is.`]
        : []),
      ...noMarkers(op),
    ],
  });

const keptTogether = (op: OpOf<"RewriteNow">, held: ReadonlyArray<FixedBlockText>) => {
  const owners = Array.map(op.paragraphs, (paragraph) =>
    Array.dedupe(
      Array.filterMap(paragraphLabels(paragraph), (label) =>
        Option.map(
          Array.findFirst(held, ({ marked }) => Array.contains(markerLabelsOf(marked), label)),
          ({ block }) => block.blockId,
        ),
      ),
    ),
  );

  return (
    Array.every(owners, (blockIds) => blockIds.length <= 1) &&
    Array.dedupe(Array.flatten(owners)).length === Array.flatten(owners).length
  );
};

const rewriteNowProblems = (ctx: StoryPassContext, op: OpOf<"RewriteNow">) =>
  Array.match(
    Array.filter(fixedTextBlocks(ctx), ({ block }) => replacedByRewriteNow(block)),
    {
      onEmpty: () => noMarkers(op),
      onNonEmpty: (held) => [
        ...(held.length > STORY_NOW_MAX_PARAGRAPHS
          ? [
              `${blockList(held)} hold text you can't change, which RewriteNow can't keep in ${STORY_NOW_MAX_PARAGRAPHS} paragraphs, so revise them with ReviseBlock instead.`,
            ]
          : []),
        ...keepProblems(
          op,
          Array.flatMap(held, ({ marked }) => markerLabelsOf(marked)),
        ),
        ...(keptTogether(op, held) ? [] : [SPLIT_MARKERS]),
      ],
    },
  );

const foldProblems = (ctx: StoryPassContext, op: OpOf<"FoldHistory">) => {
  const folded = Array.filter(ctx.blocks, ({ blockId }) => Array.contains(op.blockIds, blockId));
  const held = Array.filterMap(folded, ({ blockId }) => fixedBlockText(ctx, blockId));

  return [
    ...Array.filterMap(folded, ({ blockId }) =>
      Option.liftPredicate(
        `${blockId} holds text you can't change, so leave it out of the fold.`,
        () => sectionHoldsFixedText(ctx, blockId),
      ),
    ),
    ...Array.match(held, {
      onEmpty: () => noMarkers(op),
      onNonEmpty: ([only, ...more]) =>
        Array.match(more, {
          onEmpty: () => keepProblems(op, markerLabelsOf(only.marked)),
          onNonEmpty: () => [
            `${blockList(held)} hold text you can't change, so fold at most one of them.`,
          ],
        }),
    }),
  ];
};

const opFixedTextProblems = (ctx: StoryPassContext, op: StoryOp) =>
  Match.value(op).pipe(
    Match.discriminators("kind")({
      ReviseBlock: (revise) => reviseProblems(ctx, revise),
      RewriteNow: (rewrite) => rewriteNowProblems(ctx, rewrite),
      FoldHistory: (fold) => foldProblems(ctx, fold),
    }),
    Match.orElse(noMarkers),
  );

export const fixedTextProblems = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) =>
  Array.flatMap(ops, (at) =>
    Array.map(opFixedTextProblems(ctx, at.op), (message) =>
      opProblem({ kind: "fixedText", at, message }),
    ),
  );
