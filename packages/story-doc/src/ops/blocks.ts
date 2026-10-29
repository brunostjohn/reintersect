import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryAgentOp, StoryRejectReason } from "./schema.ts";
import type { InsertionPoint, OpContext, OpOutcome } from "./types.ts";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, type Node, Slice } from "@tiptap/pm/model";
import { ReplaceStep } from "@tiptap/pm/transform";
import { Array, Either, HashSet, Option, pipe } from "effect";
import {
  AGENT_FORBIDDEN_TYPES,
  appendToLastTextblock,
  assignBlockIds,
  gateInline,
  gatesCovered,
  hasHiddenContent,
  hiddenRuns,
  parseNodes,
  withBlockId,
} from "./content.ts";
import { mayRewrite, targetBlock, visibleToPass } from "./guards.ts";
import { blockHash } from "./hash.ts";
import {
  blockIdsIn,
  docBlockIds,
  gatesOf,
  insertionPoint,
  refBlockId,
  removalTarget,
  slotOf,
} from "./locate.ts";
import { applyStep, insertNodes, removeNode, replaceNode } from "./primitives.ts";

type InsertBlocksOp = Extract<StoryAgentOp, { _tag: "insertBlocks" }>;
type ReplaceBlockOp = Extract<StoryAgentOp, { _tag: "replaceBlock" }>;
type DeleteBlockOp = Extract<StoryAgentOp, { _tag: "deleteBlock" }>;
type MoveBlockOp = Extract<StoryAgentOp, { _tag: "moveBlock" }>;

interface PlacementOptions {
  readonly context: OpContext;
  readonly point: InsertionPoint;
  readonly nodes: ReadonlyArray<Node>;
  readonly gate: StoryGate | null;
}

interface Placement {
  readonly nodes: ReadonlyArray<Node>;
  readonly outer: ReadonlyArray<StoryGate>;
}

const placeUnderGate = ({ context, point, nodes, gate }: PlacementOptions) => {
  if (gate === null || gate === point.gate) {
    return Either.right<Placement>({ nodes, outer: gatesOf(point.gate ?? gate) });
  }

  if (point.docLevel) {
    const section = context.options.schema.nodes[STORY_NODE.privateSection].create(
      { blockId: context.options.newBlockId(), gate },
      Fragment.fromArray(nodes),
    );

    return Either.right<Placement>({ nodes: [section], outer: [] });
  }

  return Either.map(
    Either.all(Array.map(nodes, (node) => gateInline(node, gate))),
    (gated): Placement => ({ nodes: gated, outer: [...gatesOf(point.gate), gate] }),
  );
};

const insertPlaced = (context: OpContext, point: InsertionPoint, placement: Placement) =>
  gatesCovered({ ...placement, passGateCovers: context.options.passGateCovers })
    ? insertNodes({ scratch: context.scratch, point, nodes: placement.nodes })
    : Either.left("gateViolation" as const);

export const insertBlocks = (context: OpContext, op: InsertBlocksOp): OpOutcome =>
  pipe(
    Either.fromOption(
      insertionPoint(context.scratch.doc, op.after),
      () => "blockNotFound" as const,
    ),
    Either.flatMap((point) =>
      pipe(
        parseNodes({
          schema: context.options.schema,
          json: op.blocks,
          kind: "block",
          forbidden: AGENT_FORBIDDEN_TYPES,
        }),
        Either.map((nodes) =>
          assignBlockIds({
            nodes,
            taken: docBlockIds(context.scratch.doc),
            newBlockId: context.options.newBlockId,
          }),
        ),
        Either.flatMap((nodes) => placeUnderGate({ context, point, nodes, gate: op.gate })),
        Either.flatMap((placement) => insertPlaced(context, point, placement)),
      ),
    ),
  );

export const replaceBlock = (context: OpContext, op: ReplaceBlockOp): OpOutcome =>
  pipe(
    targetBlock(context, op),
    Either.filterOrLeft(
      (located) => located.node.type.name !== STORY_NODE.privateSection,
      (): StoryRejectReason => "invalidContent",
    ),
    Either.filterOrLeft(
      (located) => mayRewrite(context, located.node),
      (): StoryRejectReason => "blockProtected",
    ),
    Either.filterOrLeft(
      (located) => visibleToPass(context, located),
      (): StoryRejectReason => "gateViolation",
    ),
    Either.flatMap((located) =>
      pipe(
        parseNodes({
          schema: context.options.schema,
          json: [op.block],
          kind: "block",
          forbidden: AGENT_FORBIDDEN_TYPES,
        }),
        Either.flatMap((nodes) =>
          Either.fromOption(Array.head(nodes), (): StoryRejectReason => "invalidContent"),
        ),
        Either.map((node) =>
          assignBlockIds({
            nodes: [withBlockId(node, op.blockId)],
            taken: HashSet.difference(
              docBlockIds(context.scratch.doc),
              HashSet.fromIterable(blockIdsIn(located.node)),
            ),
            newBlockId: context.options.newBlockId,
          }),
        ),
        Either.flatMap((nodes) =>
          Either.fromOption(Array.head(nodes), (): StoryRejectReason => "invalidContent"),
        ),
        Either.filterOrLeft(
          (node) =>
            gatesCovered({
              nodes: [node],
              outer: gatesOf(located.gate),
              passGateCovers: context.options.passGateCovers,
            }),
          (): StoryRejectReason => "gateViolation",
        ),
        Either.flatMap((node) =>
          Array.match(hiddenRuns(located.node, context.origin.passGate), {
            onEmpty: () => Either.right(node),
            onNonEmpty: (runs) =>
              Either.fromOption(appendToLastTextblock(node, runs), () => "gateViolation" as const),
          }),
        ),
        Either.flatMap((node) => replaceNode({ scratch: context.scratch, located, next: node })),
      ),
    ),
  );

export const deleteBlock = (context: OpContext, op: DeleteBlockOp): OpOutcome =>
  pipe(
    targetBlock(context, op),
    Either.map(removalTarget),
    Either.filterOrLeft(
      (located) => mayRewrite(context, located.node),
      (): StoryRejectReason => "blockProtected",
    ),
    Either.filterOrLeft(
      (located) =>
        visibleToPass(context, located) && !hasHiddenContent(located.node, context.origin.passGate),
      (): StoryRejectReason => "gateViolation",
    ),
    Either.flatMap((located) => removeNode(context.scratch, located)),
  );

export const moveBlock = (context: OpContext, op: MoveBlockOp): OpOutcome =>
  pipe(
    targetBlock(context, op),
    Either.filterOrLeft(
      (located) => mayRewrite(context, located.node),
      (): StoryRejectReason => "blockProtected",
    ),
    Either.filterOrLeft(
      (located) =>
        visibleToPass(context, located) && !hasHiddenContent(located.node, context.origin.passGate),
      (): StoryRejectReason => "gateViolation",
    ),
    Either.filterOrLeft(
      (located) =>
        !Option.exists(refBlockId(op.after), (refId) =>
          Array.contains(blockIdsIn(located.node), refId),
        ),
      (): StoryRejectReason => "invalidContent",
    ),
    Either.flatMap((located) =>
      pipe(
        Either.fromOption(
          insertionPoint(context.scratch.doc, op.after),
          (): StoryRejectReason => "blockNotFound",
        ),
        Either.filterOrLeft(
          (point) => located.gate === null || point.gate === located.gate,
          (): StoryRejectReason => "gateViolation",
        ),
        Either.map(() => located),
      ),
    ),
    Either.flatMap((located) => {
      const removal = removalTarget(located);
      const removalStep = new ReplaceStep(
        removal.pos,
        removal.pos + removal.node.nodeSize,
        Slice.empty,
      );

      if (!applyStep(context.scratch, removalStep)) return Either.left("invalidContent" as const);

      return pipe(
        Either.fromOption(
          insertionPoint(context.scratch.doc, op.after),
          (): StoryRejectReason => "blockNotFound",
        ),
        Either.flatMap((point) =>
          insertNodes({ scratch: context.scratch, point, nodes: [located.node] }),
        ),
        Either.map(() => ({
          before: [located.node],
          after: [located.node],
          inverse: [
            {
              _tag: "returnBlock" as const,
              blockId: op.blockId,
              expectedHash: blockHash(located.node),
              slot: slotOf(located),
              gate: located.gate,
            },
          ],
        })),
      );
    }),
  );
