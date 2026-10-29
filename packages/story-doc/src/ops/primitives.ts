import type { StoryRejectReason, StoryRevertChange } from "./schema.ts";
import type { InsertionPoint, LocatedBlock, OpChange, OpOutcome } from "./types.ts";
import { Fragment, type Node, Slice } from "@tiptap/pm/model";
import { ReplaceStep, type Step, type Transform } from "@tiptap/pm/transform";
import { Array, Either, Option } from "effect";
import { blockHash } from "./hash.ts";
import { blockIdOf, locateBlock, slotOf } from "./locate.ts";

interface InsertNodesOptions {
  readonly scratch: Transform;
  readonly point: InsertionPoint;
  readonly nodes: ReadonlyArray<Node>;
}

interface ReplaceNodeOptions {
  readonly scratch: Transform;
  readonly located: LocatedBlock;
  readonly next: Node;
}

export const NO_CHANGE: OpChange = { before: [], after: [], inverse: [] };

export const applyStep = (scratch: Transform, step: Step) =>
  Either.match(
    Either.try(() => scratch.maybeStep(step)),
    {
      onLeft: () => false,
      onRight: (result) => result.failed === null,
    },
  );

const nodeSlice = (nodes: ReadonlyArray<Node>) => new Slice(Fragment.fromArray(nodes), 0, 0);

const outcome = (applied: boolean, change: OpChange): OpOutcome =>
  applied ? Either.right(change) : Either.left("invalidContent");

export const removalsOf = (nodes: ReadonlyArray<Node>): ReadonlyArray<StoryRevertChange> =>
  Array.reverse(
    Array.filterMap(nodes, (node) =>
      Option.map(blockIdOf(node), (blockId) => ({
        _tag: "removeBlock" as const,
        blockId,
        expectedHash: blockHash(node),
      })),
    ),
  );

export const insertNodes = ({ scratch, point, nodes }: InsertNodesOptions) =>
  outcome(applyStep(scratch, new ReplaceStep(point.pos, point.pos, nodeSlice(nodes))), {
    before: [],
    after: nodes,
    inverse: removalsOf(nodes),
  });

export const removeNode = (scratch: Transform, located: LocatedBlock) =>
  outcome(
    applyStep(
      scratch,
      new ReplaceStep(located.pos, located.pos + located.node.nodeSize, Slice.empty),
    ),
    {
      before: [located.node],
      after: [],
      inverse: Option.match(blockIdOf(located.node), {
        onNone: () => [],
        onSome: (blockId) => [
          {
            _tag: "reinsertBlock" as const,
            blockId,
            before: located.node.toJSON(),
            slot: slotOf(located),
            gate: located.gate,
          },
        ],
      }),
    },
  );

const replacedChange = (located: LocatedBlock, next: Node): OpChange => ({
  before: [located.node],
  after: [next],
  inverse: Option.match(blockIdOf(next), {
    onNone: () => [],
    onSome: (blockId) => [
      {
        _tag: "restoreBlock" as const,
        blockId,
        expectedHash: blockHash(next),
        before: located.node.toJSON(),
        gate: located.gate,
      },
    ],
  }),
});

export const replaceNode = ({ scratch, located, next }: ReplaceNodeOptions) =>
  outcome(
    applyStep(
      scratch,
      new ReplaceStep(located.pos, located.pos + located.node.nodeSize, nodeSlice([next])),
    ),
    replacedChange(located, next),
  );

export const changedInPlace = (scratch: Transform, located: LocatedBlock): OpOutcome =>
  Option.match(
    Option.flatMap(blockIdOf(located.node), (blockId) => locateBlock(scratch.doc, blockId)),
    {
      onNone: () => Either.left("invalidContent" as const),
      onSome: (next) => Either.right(replacedChange(located, next.node)),
    },
  );

export const combineChanges = (changes: ReadonlyArray<OpChange>): OpChange => ({
  before: Array.flatMap(changes, (change) => change.before),
  after: Array.flatMap(changes, (change) => change.after),
  inverse: Array.flatMap(Array.reverse(changes), (change) => change.inverse),
});

const NO_CHANGES: Either.Either<ReadonlyArray<OpChange>, StoryRejectReason> = Either.right([]);

export const sequenceChanges = (steps: ReadonlyArray<() => OpOutcome>) =>
  Either.map(
    Array.reduce(steps, NO_CHANGES, (done, step) =>
      Either.flatMap(done, (changes) => Either.map(step(), (change) => [...changes, change])),
    ),
    combineChanges,
  );
