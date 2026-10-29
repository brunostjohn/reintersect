import type { StoryOp } from "#stories/write/contract";
import type { StoryPassContext } from "#stories/write/types";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option } from "effect";
import { storyOpSentences } from "#stories/write/ops";
import { nodeBlockId } from "#stories/write/passRead";
import {
  isPrivateInsert,
  opGates,
  ownGatesOf,
  placePrivateInserts,
} from "#stories/write/readerSet";
import { simulateOps } from "#stories/write/simulate";
import { StoryPass } from "#stories/write/types";
import { privateWordCount, STORY_PRIVATE_MAX_WRITER_WORDS } from "#stories/write/validate/budgets";

const indexed = (ops: ReadonlyArray<StoryOp>) => Array.map(ops, (op, index) => ({ index, op }));

const mixesGates = (ctx: StoryPassContext, cite: ReadonlyArray<string>) =>
  ownGatesOf(ctx, cite).length > 1;

export const mixedGateSentences = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOp>) =>
  StoryPass.$is("Audience")(ctx.pass)
    ? 0
    : Array.filter(
        Array.flatMap(ops, (op) => storyOpSentences(op)),
        ({ cite }) => mixesGates(ctx, cite),
      ).length +
      Array.filter(
        ops,
        (op) =>
          opGates(ctx, op).length > 1 &&
          !Array.some(storyOpSentences(op), ({ cite }) => mixesGates(ctx, cite)),
      ).length;

export const privateBudgetOver = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOp>) => {
  const before = privateWordCount(ctx.pass, ctx.blocks);
  const after = privateWordCount(
    ctx.pass,
    simulateOps({ blocks: ctx.blocks, ops: indexed(ops), pass: ctx.pass }),
  );

  return !StoryPass.$is("Audience")(ctx.pass) &&
    after > STORY_PRIVATE_MAX_WRITER_WORDS &&
    after > before
    ? 1
    : 0;
};

const sharedEnd = (ctx: StoryPassContext) => {
  const top = ctx.read.doc.content ?? [];
  const sharedIds = Array.filterMap(ctx.read.blocks, ({ blockId, gate }) =>
    Option.liftPredicate(blockId, () => gate === null),
  );

  return Option.map(
    Array.findFirstIndex(
      top,
      (node) => node.type === STORY_NODE.region && node.attrs?.kind === "history",
    ),
    (end) => ({
      top,
      lastShared: Option.getOrElse(
        Array.findLastIndex(Array.take(top, end), (node) =>
          Option.exists(nodeBlockId(node), (blockId) => Array.contains(sharedIds, blockId)),
        ),
        () => -1,
      ),
    }),
  );
};

export const misplacedInserts = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOp>) =>
  StoryPass.$is("Audience")(ctx.pass)
    ? 0
    : Option.match(sharedEnd(ctx), {
        onNone: () => 0,
        onSome: ({ top, lastShared }) =>
          Array.filter(placePrivateInserts(ctx, ops), (op) =>
            isPrivateInsert(op)
              ? !Option.exists(
                  Array.findFirstIndex(top, (node) =>
                    Option.contains(nodeBlockId(node), op.afterBlockId),
                  ),
                  (position) => position >= lastShared,
                )
              : false,
          ).length,
      });
