import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type {
  StoryAgentOp,
  StoryOpResult,
  StoryRejectReason,
  StoryRevertChange,
} from "./schema.ts";
import type { LocatedBlock, OpContext, OpOutcome } from "./types.ts";
import { Slice } from "@tiptap/pm/model";
import { ReplaceStep } from "@tiptap/pm/transform";
import { Array, Either, HashSet, Match, Option, Predicate, pipe } from "effect";
import { assignBlockIds, parseNodes, RESTORE_FORBIDDEN_TYPES, withBlockId } from "./content.ts";
import { blockHash } from "./hash.ts";
import {
  blockIdsIn,
  docBlockIds,
  isStructural,
  locateBlock,
  removalTarget,
  slotOf,
  slotPoint,
} from "./locate.ts";
import { applyStep, insertNodes, removeNode, replaceNode, sequenceChanges } from "./primitives.ts";
import { replaceTitle, titleNode, titleOf } from "./title.ts";

type RevertWriteOp = Extract<StoryAgentOp, { _tag: "revertWrite" }>;
type RevertChangeOf<Tag extends StoryRevertChange["_tag"]> = Extract<
  StoryRevertChange,
  { _tag: Tag }
>;

interface RevertWriteOpOptions {
  readonly writeId: string;
  readonly results: ReadonlyArray<StoryOpResult>;
}

interface RestoredNodeOptions {
  readonly blockId: string;
  readonly before: StoryNodeJson;
  readonly taken: HashSet.HashSet<string>;
}

const conflict = (): StoryRejectReason => "undoConflict";

const narrowsOrKeeps = (recorded: StoryGate | null, current: StoryGate | null) =>
  recorded === null || recorded === current;

const conflictOnFailure = (outcome: OpOutcome) =>
  Either.mapLeft(
    outcome,
    (reason): StoryRejectReason => (reason === "invalidContent" ? "undoConflict" : reason),
  );

const unchangedBlock = (context: OpContext, blockId: string, expectedHash: string) =>
  pipe(
    Either.fromOption(locateBlock(context.scratch.doc, blockId), conflict),
    Either.filterOrLeft(
      (located) => !isStructural(located.node),
      () => "blockProtected" as const,
    ),
    Either.filterOrLeft((located) => blockHash(located.node) === expectedHash, conflict),
  );

const restoredNode = (context: OpContext, { blockId, before, taken }: RestoredNodeOptions) =>
  pipe(
    parseNodes({
      schema: context.options.schema,
      json: [before],
      kind: "block",
      forbidden: RESTORE_FORBIDDEN_TYPES,
    }),
    Either.flatMap((nodes) =>
      Either.fromOption(Array.head(nodes), (): StoryRejectReason => "invalidContent"),
    ),
    Either.map((node) =>
      assignBlockIds({
        nodes: [withBlockId(node, blockId)],
        taken,
        newBlockId: context.options.newBlockId,
      }),
    ),
    Either.flatMap((nodes) =>
      Either.fromOption(Array.head(nodes), (): StoryRejectReason => "invalidContent"),
    ),
  );

const pointFor = (context: OpContext, change: RevertChangeOf<"reinsertBlock" | "returnBlock">) =>
  pipe(
    Either.fromOption(slotPoint(context.scratch.doc, change.slot), conflict),
    Either.filterOrLeft((point) => narrowsOrKeeps(change.gate, point.gate), conflict),
  );

const removeBlock = (context: OpContext, change: RevertChangeOf<"removeBlock">) =>
  Either.flatMap(unchangedBlock(context, change.blockId, change.expectedHash), (located) =>
    conflictOnFailure(removeNode(context.scratch, removalTarget(located))),
  );

const restoreBlock = (context: OpContext, change: RevertChangeOf<"restoreBlock">) =>
  pipe(
    unchangedBlock(context, change.blockId, change.expectedHash),
    Either.filterOrLeft((located) => narrowsOrKeeps(change.gate, located.gate), conflict),
    Either.flatMap((located) =>
      pipe(
        restoredNode(context, {
          blockId: change.blockId,
          before: change.before,
          taken: HashSet.difference(
            docBlockIds(context.scratch.doc),
            HashSet.fromIterable(blockIdsIn(located.node)),
          ),
        }),
        Either.flatMap((node) =>
          conflictOnFailure(replaceNode({ scratch: context.scratch, located, next: node })),
        ),
      ),
    ),
  );

const reinsertBlock = (context: OpContext, change: RevertChangeOf<"reinsertBlock">) =>
  Option.isSome(locateBlock(context.scratch.doc, change.blockId))
    ? Either.left(conflict())
    : pipe(
        pointFor(context, change),
        Either.flatMap((point) =>
          Either.flatMap(
            restoredNode(context, {
              blockId: change.blockId,
              before: change.before,
              taken: docBlockIds(context.scratch.doc),
            }),
            (node) =>
              conflictOnFailure(insertNodes({ scratch: context.scratch, point, nodes: [node] })),
          ),
        ),
      );

const moveBack = (
  context: OpContext,
  change: RevertChangeOf<"returnBlock">,
  located: LocatedBlock,
) => {
  const removal = removalTarget(located);
  const removed = applyStep(
    context.scratch,
    new ReplaceStep(removal.pos, removal.pos + removal.node.nodeSize, Slice.empty),
  );

  return pipe(
    Either.liftPredicate(removed, (applied) => applied, conflict),
    Either.flatMap(() => pointFor(context, change)),
    Either.flatMap((point) =>
      conflictOnFailure(insertNodes({ scratch: context.scratch, point, nodes: [located.node] })),
    ),
    Either.map(() => ({
      before: [located.node],
      after: [located.node],
      inverse: [
        {
          _tag: "returnBlock" as const,
          blockId: change.blockId,
          expectedHash: change.expectedHash,
          slot: slotOf(located),
          gate: located.gate,
        },
      ],
    })),
  );
};

const returnBlock = (context: OpContext, change: RevertChangeOf<"returnBlock">) =>
  pipe(
    unchangedBlock(context, change.blockId, change.expectedHash),
    Either.filterOrLeft(
      (located) =>
        !Array.some(
          Array.filter([change.slot.parentId, change.slot.afterId], Predicate.isNotNull),
          (blockId) => Array.contains(blockIdsIn(located.node), blockId),
        ),
      conflict,
    ),
    Either.flatMap((located) => moveBack(context, change, located)),
  );

const restoreTitle = (context: OpContext, change: RevertChangeOf<"restoreTitle">) =>
  pipe(
    Either.fromOption(titleOf(context.scratch.doc), conflict),
    Either.filterOrLeft((title) => blockHash(title) === change.expectedHash, conflict),
    Either.flatMap(() =>
      conflictOnFailure(replaceTitle(context.scratch, titleNode(context.options.schema, change))),
    ),
  );

const applyChange = (context: OpContext, change: StoryRevertChange): OpOutcome =>
  Match.valueTags(change, {
    removeBlock: (each) => removeBlock(context, each),
    restoreBlock: (each) => restoreBlock(context, each),
    reinsertBlock: (each) => reinsertBlock(context, each),
    returnBlock: (each) => returnBlock(context, each),
    restoreTitle: (each) => restoreTitle(context, each),
  });

export const revertWrite = (context: OpContext, op: RevertWriteOp): OpOutcome =>
  sequenceChanges(Array.map(op.changes, (change) => () => applyChange(context, change)));

export const revertWriteOp = ({ writeId, results }: RevertWriteOpOptions) =>
  Option.map(
    Option.liftPredicate(
      Array.flatMap(Array.reverse(results), (result) =>
        result._tag === "applied" ? result.inverse : [],
      ),
      Array.isNonEmptyArray,
    ),
    (changes): RevertWriteOp => ({ _tag: "revertWrite", writeId, changes }),
  );
