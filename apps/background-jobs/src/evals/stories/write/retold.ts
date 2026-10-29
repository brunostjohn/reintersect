import type { StoryOp } from "#stories/write/contract";
import type { StoryPassContext } from "#stories/write/types";
import { Array, Equal, HashSet, pipe } from "effect";
import { citedSources } from "#stories/write/applyDedupe";
import { storyOpSentences } from "#stories/write/ops";
import { alreadyTold } from "#stories/write/scope";
import { citesOnlyOtherGates, quotesOtherGates } from "#stories/write/validate/ownGate";

export const retoldSentences = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOp>) => {
  const told = pipe(
    Array.filter(ctx.blocks, (block) => alreadyTold(ctx.pass, block)),
    Array.flatMap(({ sentences }) => Array.map(sentences, ({ cites }) => citedSources(ctx, cites))),
    Array.filter((sources) => HashSet.size(sources) > 0),
  );
  const retold = (cite: ReadonlyArray<string>) =>
    citesOnlyOtherGates(ctx, cite) ||
    Array.some(told, (sources) => Equal.equals(sources, citedSources(ctx, cite)));

  return (
    Array.filter(
      Array.flatMap(ops, (op) => storyOpSentences(op)),
      ({ cite }) => retold(cite),
    ).length + Array.filter(ops, (op) => quotesOtherGates(ctx, op)).length
  );
};
