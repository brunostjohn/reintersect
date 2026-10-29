import type { BlockRef, StoryAgentOp } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryOpSteps } from "#stories/write/collabOps";
import type { StoryOp } from "#stories/write/contract";
import type { FixedBlockText } from "#stories/write/fixedText";
import type { StoryBlockView, StoryPassContext } from "#stories/write/types";
import { visibleBlockHash } from "@reintersect/story-doc";
import { Array, Equivalence, Option, pipe } from "effect";
import { deleteOf, insertAfter, singleStep, targetsOf } from "#stories/write/collabOps";
import { paragraphLabels } from "#stories/write/fixedText";
import { rebuildSegments } from "#stories/write/markedSegments";
import { markerLabelsOf } from "#stories/write/markedText";
import { headingNode, proseNodes, sentenceRuns } from "#stories/write/nodes";
import { nodeBlockId } from "#stories/write/passRead";
import { STORY_HEADING_KIND } from "#stories/write/types";

type OpOf<Kind extends StoryOp["kind"]> = Extract<StoryOp, { readonly kind: Kind }>;

export interface ReviseAroundFixedOptions {
  readonly ctx: StoryPassContext;
  readonly block: StoryBlockView;
  readonly op: OpOf<"ReviseBlock">;
  readonly fixed: FixedBlockText;
}

export interface RewriteNowAroundFixedOptions {
  readonly ctx: StoryPassContext;
  readonly op: OpOf<"RewriteNow">;
  readonly existing: ReadonlyArray<string>;
  readonly fixed: Array.NonEmptyReadonlyArray<FixedBlockText>;
}

export interface FoldAroundFixedOptions {
  readonly ctx: StoryPassContext;
  readonly folded: ReadonlyArray<StoryBlockView>;
  readonly fixed: FixedBlockText;
  readonly entry: StoryNodeJson;
}

interface NowPlan {
  readonly ops: ReadonlyArray<StoryAgentOp>;
  readonly pending: ReadonlyArray<StoryNodeJson>;
  readonly last: Option.Option<string>;
  readonly anchored: ReadonlyArray<string>;
}

const EMPTY_PLAN: NowPlan = { ops: [], pending: [], last: Option.none(), anchored: [] };

const sameBlocks = Array.getEquivalence(Equivalence.string);

const segmentsOp = (fixed: FixedBlockText, runs: ReadonlyArray<StoryNodeJson>) =>
  Option.map(
    rebuildSegments({ marked: fixed.marked, runs }),
    (segments): StoryAgentOp => ({
      _tag: "replaceSegments",
      blockId: fixed.block.blockId,
      expectedHash: visibleBlockHash(fixed.node, fixed.gates),
      segments,
    }),
  );

const refBefore = (ctx: StoryPassContext, blockId: string) => {
  const top = ctx.read.doc.content ?? [];

  return pipe(
    Array.findFirstIndex(top, (node) => Option.contains(nodeBlockId(node), blockId)),
    Option.flatMap((index) => Array.last(Array.filterMap(Array.take(top, index), nodeBlockId))),
    Option.match({
      onNone: (): BlockRef => "start",
      onSome: (before): BlockRef => ({ blockId: before }),
    }),
  );
};

const insertPending = (pending: ReadonlyArray<StoryNodeJson>, after: BlockRef) =>
  Array.match(pending, {
    onEmpty: () => Array.empty<StoryAgentOp>(),
    onNonEmpty: (blocks) => [insertAfter({ after, blocks, gate: null })],
  });

const anchorOf = (fixed: ReadonlyArray<FixedBlockText>, labels: ReadonlyArray<number>) =>
  Option.flatMap(Array.head(labels), (first) =>
    Array.findFirst(fixed, ({ marked }) => Array.contains(markerLabelsOf(marked), first)),
  );

const planParagraph =
  (ctx: StoryPassContext, fixed: ReadonlyArray<FixedBlockText>) =>
  (
    plan: Option.Option<NowPlan>,
    [node, labels]: readonly [StoryNodeJson, ReadonlyArray<number>],
  ): Option.Option<NowPlan> =>
    Option.flatMap(plan, (current) =>
      Option.match(anchorOf(fixed, labels), {
        onNone: () =>
          Option.some<NowPlan>({ ...current, pending: Array.append(current.pending, node) }),
        onSome: (held) =>
          Option.map(
            segmentsOp(held, node.content ?? []),
            (replace): NowPlan => ({
              ops: [
                ...current.ops,
                ...insertPending(
                  current.pending,
                  Option.match(current.last, {
                    onNone: () => refBefore(ctx, held.block.blockId),
                    onSome: (blockId): BlockRef => ({ blockId }),
                  }),
                ),
                replace,
              ],
              pending: [],
              last: Option.some(held.block.blockId),
              anchored: Array.append(current.anchored, held.block.blockId),
            }),
          ),
      }),
    );

export const reviseAroundFixed = ({ ctx, block, op, fixed }: ReviseAroundFixedOptions) =>
  pipe(
    Option.flatMap(
      Option.liftPredicate(op.paragraphs, (paragraphs) => paragraphs.length === 1),
      Array.head,
    ),
    Option.map(({ sentences }) =>
      block.kind === STORY_HEADING_KIND
        ? (headingNode(
            Array.join(
              Array.map(sentences, ({ text }) => text),
              " ",
            ),
          ).content ?? [])
        : sentenceRuns(ctx, sentences),
    ),
    Option.flatMap((runs) => segmentsOp(fixed, runs)),
    Option.flatMap(singleStep),
  );

export const rewriteNowAroundFixed = ({
  ctx,
  op,
  existing,
  fixed,
}: RewriteNowAroundFixedOptions) => {
  const held = Array.map(fixed, ({ block }) => block.blockId);

  return pipe(
    Array.reduce(
      Array.zip(proseNodes(ctx, op.paragraphs), Array.map(op.paragraphs, paragraphLabels)),
      Option.some(EMPTY_PLAN),
      planParagraph(ctx, fixed),
    ),
    Option.filter(({ anchored }) => sameBlocks(anchored, held)),
    Option.flatMap((plan) =>
      Option.map(
        targetsOf(ctx, Array.difference(existing, held)),
        (removed): StoryOpSteps => ({
          primary: [
            ...plan.ops,
            ...Option.match(plan.last, {
              onNone: () => Array.empty<StoryAgentOp>(),
              onSome: (blockId) => insertPending(plan.pending, { blockId }),
            }),
          ],
          cleanup: Array.map(removed, deleteOf),
        }),
      ),
    ),
  );
};

export const foldAroundFixed = ({ ctx, folded, fixed, entry }: FoldAroundFixedOptions) =>
  Option.map(
    Option.all({
      replace: segmentsOp(fixed, entry.content ?? []),
      removed: targetsOf(
        ctx,
        Array.filter(
          Array.map(folded, ({ blockId }) => blockId),
          (blockId) => blockId !== fixed.block.blockId,
        ),
      ),
    }),
    ({ replace, removed }): StoryOpSteps => ({
      primary: [replace],
      cleanup: Array.map(removed, deleteOf),
    }),
  );
