import type { StoryGate } from "@reintersect/effect/schema";
import type { BlockRef, StoryAgentOp } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryBlockTarget } from "#stories/write/passRead";
import type { StoryPassContext } from "#stories/write/types";
import { Array, Option, Order, pipe } from "effect";
import { STORY_TITLE_BLOCK_ID } from "#stories/write/blockList";
import { blockTarget, holdsGatedRuns } from "#stories/write/passRead";

export interface StoryOpSteps {
  readonly primary: ReadonlyArray<StoryAgentOp>;
  readonly cleanup: ReadonlyArray<StoryAgentOp>;
}

interface KeptCandidate {
  readonly blockId: string;
  readonly index: number;
  readonly hidden: boolean;
}

const KEEP_ORDER = Order.combine(
  Order.mapInput(Order.reverse(Order.boolean), (kept: KeptCandidate) => kept.hidden),
  Order.mapInput(Order.number, (kept: KeptCandidate) => kept.index),
);

const BY_POSITION = Order.mapInput(Order.number, (kept: KeptCandidate) => kept.index);

export const nonEmptyNodes = (nodes: ReadonlyArray<StoryNodeJson>) =>
  Option.liftPredicate(nodes, Array.isNonEmptyReadonlyArray);

export const blockById = (ctx: StoryPassContext, blockId: string) =>
  Array.findFirst(ctx.blocks, (block) => block.blockId === blockId);

export const targetsOf = (ctx: StoryPassContext, blockIds: ReadonlyArray<string>) =>
  Option.all(Array.map(blockIds, (blockId) => blockTarget(ctx, blockId)));

export const afterRef = (afterBlockId: string): BlockRef =>
  afterBlockId === STORY_TITLE_BLOCK_ID ? "start" : { blockId: afterBlockId };

export interface InsertAfterOptions {
  readonly after: BlockRef;
  readonly blocks: Array.NonEmptyReadonlyArray<StoryNodeJson>;
  readonly gate: StoryGate | null;
}

export const insertAfter = ({ after, blocks, gate }: InsertAfterOptions): StoryAgentOp => ({
  _tag: "insertBlocks",
  after,
  blocks,
  gate,
});

export const replaceWith = (target: StoryBlockTarget, block: StoryNodeJson): StoryAgentOp => ({
  _tag: "replaceBlock",
  ...target,
  block,
});

export const deleteOf = (target: StoryBlockTarget): StoryAgentOp => ({
  _tag: "deleteBlock",
  ...target,
});

export const singleStep = (op: StoryAgentOp) =>
  Option.some<StoryOpSteps>({ primary: [op], cleanup: [] });

interface KeptForOptions {
  readonly ctx: StoryPassContext;
  readonly existing: ReadonlyArray<string>;
  readonly count: number;
}

const keptFor = ({ ctx, existing, count }: KeptForOptions) =>
  pipe(
    Array.map(existing, (blockId, index) => ({
      blockId,
      index,
      hidden: holdsGatedRuns(ctx, blockId),
    })),
    Array.sort(KEEP_ORDER),
    Array.take(count),
    Array.sort(BY_POSITION),
    Array.map(({ blockId }) => blockId),
  );

export interface RewriteBlocksOptions {
  readonly ctx: StoryPassContext;
  readonly existing: ReadonlyArray<string>;
  readonly fresh: Array.NonEmptyReadonlyArray<StoryNodeJson>;
  readonly anchor: Option.Option<string>;
  readonly gate: StoryGate | null;
}

export const rewriteBlocks = ({ ctx, existing, fresh, anchor, gate }: RewriteBlocksOptions) => {
  const kept = keptFor({ ctx, existing, count: fresh.length });
  const removed = Array.difference(existing, kept);

  return Array.match(kept, {
    onEmpty: () =>
      Option.map(anchor, (after) => ({
        primary: [insertAfter({ after: { blockId: after }, blocks: fresh, gate })],
        cleanup: Array.empty<StoryAgentOp>(),
      })),
    onNonEmpty: (keptIds) =>
      Option.map(
        Option.all({ keep: targetsOf(ctx, keptIds), remove: targetsOf(ctx, removed) }),
        ({ keep, remove }) => ({
          primary: [
            ...Array.zipWith(keep, fresh, replaceWith),
            ...Option.toArray(
              Option.map(
                Option.liftPredicate(Array.drop(fresh, keep.length), Array.isNonEmptyArray),
                (extra) =>
                  insertAfter({
                    after: { blockId: Array.lastNonEmpty(keptIds) },
                    blocks: extra,
                    gate,
                  }),
              ),
            ),
          ],
          cleanup: Array.map(remove, deleteOf),
        }),
      ),
  });
};
