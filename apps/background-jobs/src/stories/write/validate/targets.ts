import type { StoryOp } from "#stories/write/contract";
import type { StoryPassContext } from "#stories/write/types";
import { Array, Either, Match, Option } from "effect";
import { replacedByRewriteNow } from "#stories/write/simulate";

export const blockById = (ctx: StoryPassContext, blockId: string) =>
  Array.findFirst(ctx.blocks, (block) => block.blockId === blockId);

export const targetBlockIds = (op: StoryOp) =>
  Match.value(op).pipe(
    Match.discriminators("kind")({
      FoldHistory: ({ blockIds }) => Array.dedupe(blockIds),
      ReviseBlock: ({ blockId }) => [blockId],
      DeleteBlock: ({ blockId }) => [blockId],
    }),
    Match.orElse(() => Array.empty<string>()),
  );

export const opTargets = (ctx: StoryPassContext, op: StoryOp) => {
  const [missing, blocks] = Array.partitionMap(targetBlockIds(op), (blockId) =>
    Option.match(blockById(ctx, blockId), {
      onNone: () => Either.left(blockId),
      onSome: Either.right,
    }),
  );

  return op.kind === "RewriteNow"
    ? { missing, blocks: Array.filter(ctx.blocks, replacedByRewriteNow) }
    : { missing, blocks };
};
