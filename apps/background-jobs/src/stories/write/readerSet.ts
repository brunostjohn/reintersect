import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryOp, StoryOpKind } from "#stories/write/contract";
import type { StoryOpAt, StoryPassContext } from "#stories/write/types";
import { STORY_NODE, type StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Either, HashMap, Option, pipe, Record } from "effect";
import { storyOpCites } from "#stories/write/ops";
import { nodeBlockId } from "#stories/write/passRead";
import { passOwns } from "#stories/write/scope";
import { blockById, targetBlockIds } from "#stories/write/validate/targets";

const PRIVATE_INSERT_KINDS: ReadonlyArray<StoryOpKind> = [
  "InsertSection",
  "InsertChart",
  "InsertMessageRun",
];

type PrivateInsert = Extract<
  StoryOp,
  { readonly kind: "InsertSection" | "InsertChart" | "InsertMessageRun" }
>;

export const isPrivateInsert = (op: StoryOp): op is PrivateInsert =>
  Array.contains(PRIVATE_INSERT_KINDS, op.kind);

export const ownGatesOf = (ctx: StoryPassContext, keys: ReadonlyArray<string>) =>
  Array.dedupe(
    Array.filterMap(keys, (key) =>
      pipe(
        Option.fromNullable(ctx.evidence.get(key)),
        Option.flatMap(({ gate }) => Option.fromNullable(gate)),
        Option.filter((gate) => passOwns(ctx.pass, gate)),
      ),
    ),
  );

export const opGates = (ctx: StoryPassContext, op: StoryOp) =>
  Array.dedupe([
    ...Array.filterMap(targetBlockIds(op), (blockId) =>
      pipe(
        blockById(ctx, blockId),
        Option.flatMap(({ gate }) => Option.fromNullable(gate)),
        Option.filter((gate) => passOwns(ctx.pass, gate)),
      ),
    ),
    ...ownGatesOf(ctx, storyOpCites(op)),
  ]);

export const opGate = (ctx: StoryPassContext, op: StoryOp) =>
  Array.match(opGates(ctx, op), {
    onEmpty: () => Option.none<StoryGate>(),
    onNonEmpty: ([gate, ...rest]) => Option.liftPredicate(gate, () => rest.length === 0),
  });

export interface GateOps {
  readonly gate: StoryGate;
  readonly ops: Array.NonEmptyReadonlyArray<StoryOpAt>;
}

export const splitByGate = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) => {
  const [unplaced, placed] = Array.partitionMap(ops, (at) =>
    Option.match(opGate(ctx, at.op), {
      onNone: () => Either.left(at),
      onSome: (gate) => Either.right({ gate, at }),
    }),
  );

  return {
    unplaced,
    byGate: pipe(
      placed,
      Array.groupBy(({ gate }) => gate),
      Record.values,
      Array.map(
        (group): GateOps => ({
          gate: Array.headNonEmpty(group).gate,
          ops: Array.map(group, ({ at }) => at),
        }),
      ),
    ),
  };
};

const isHistoryMarker = (node: StoryNodeJson) =>
  node.type === STORY_NODE.region && node.attrs?.kind === "history";

export const privateAnchor = (ctx: StoryPassContext) => {
  const top = ctx.read.doc.content ?? [];
  const gates = HashMap.fromIterable(
    Array.map(ctx.read.blocks, ({ blockId, gate }) => [blockId, gate] as const),
  );

  return Option.flatMap(Array.findFirstIndex(top, isHistoryMarker), (end) => {
    const visible = Array.filterMap(Array.take(top, end), (node) =>
      Option.map(nodeBlockId(node), (blockId) => ({
        blockId,
        gate: Option.getOrNull(Option.flatMap(HashMap.get(gates, blockId), Option.fromNullable)),
      })),
    );
    const tail = Array.reverse(
      Array.takeWhile(Array.reverse(visible), ({ gate }) => gate !== null),
    );

    return Option.map(
      Option.orElse(
        Array.findLast(tail, ({ gate }) => gate !== null && passOwns(ctx.pass, gate)),
        () => Array.last(visible),
      ),
      ({ blockId }) => blockId,
    );
  });
};

export const placePrivateInserts = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOp>) =>
  Option.match(privateAnchor(ctx), {
    onNone: () => ops,
    onSome: (afterBlockId) =>
      Array.map(ops, (op): StoryOp => (isPrivateInsert(op) ? { ...op, afterBlockId } : op)),
  });
