import type { StoryOp } from "#stories/write/contract";
import type { StoryOpAt, StoryPassContext } from "#stories/write/types";
import { Array, Option } from "effect";
import { storyOpSentences, storyRunCites } from "#stories/write/ops";
import { opGates, ownGatesOf } from "#stories/write/readerSet";
import { passOwns } from "#stories/write/scope";
import { StoryPass } from "#stories/write/types";
import { opProblem, quoted } from "./problem.ts";

const citedEntries = (ctx: StoryPassContext, keys: ReadonlyArray<string>) =>
  Array.filterMap(keys, (key) => Option.fromNullable(ctx.evidence.get(key)));

export const citesOnlyOtherGates = (ctx: StoryPassContext, keys: ReadonlyArray<string>) => {
  const entries = citedEntries(ctx, keys);

  return (
    Array.isNonEmptyReadonlyArray(entries) &&
    !Array.some(entries, ({ gate }) => passOwns(ctx.pass, gate))
  );
};

export const quotesOtherGates = (ctx: StoryPassContext, op: StoryOp) =>
  Array.some(citedEntries(ctx, storyRunCites(op)), ({ gate }) => !passOwns(ctx.pass, gate));

const ownKeys = (ctx: StoryPassContext, keys: ReadonlyArray<string>) =>
  Array.filter(keys, (key) =>
    Option.exists(
      Option.fromNullable(ctx.evidence.get(key)),
      ({ gate }) => gate !== null && passOwns(ctx.pass, gate),
    ),
  );

const mixedGateProblems = (ctx: StoryPassContext, at: StoryOpAt) => {
  const mixed = Array.filter(
    storyOpSentences(at.op),
    ({ cite }) => ownGatesOf(ctx, cite).length > 1,
  );

  return [
    ...Array.map(mixed, ({ text, cite }) =>
      opProblem({
        kind: "mixedGates",
        at,
        message: `${quoted(text)} cites private entries from more than one place (${Array.join(ownKeys(ctx, cite), ", ")}). Each sentence rests on one place's private entries, so keep one place's keys or split the point.`,
      }),
    ),
    ...Option.toArray(
      Option.liftPredicate(
        opProblem({
          kind: "mixedGates",
          at,
          message:
            "the op mixes private material from more than one place. Write one place's material per op, and revise, fold or delete blocks from one place at a time.",
        }),
        () => Array.isEmptyReadonlyArray(mixed) && opGates(ctx, at.op).length > 1,
      ),
    ),
  ];
};

export const ownGateProblems = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) =>
  Array.flatMap(ops, (at) => [
    ...(StoryPass.$is("Audience")(ctx.pass) ? [] : mixedGateProblems(ctx, at)),
    ...Array.filterMap(storyOpSentences(at.op), ({ text, cite }) =>
      Option.liftPredicate(
        opProblem({
          kind: "otherGateOnly",
          at,
          message: `${quoted(text)} cites only material from outside the group this pass writes for. Cite at least one entry that's private to exactly this group, or leave the point out for the pass that writes for that material's group.`,
        }),
        () => citesOnlyOtherGates(ctx, cite),
      ),
    ),
    ...Option.toArray(
      Option.liftPredicate(
        opProblem({
          kind: "otherGateOnly",
          at,
          message:
            "the run quotes messages from outside the group this pass writes for. Quote only messages private to exactly this group, or leave the run out.",
        }),
        () => quotesOtherGates(ctx, at.op),
      ),
    ),
  ]);
