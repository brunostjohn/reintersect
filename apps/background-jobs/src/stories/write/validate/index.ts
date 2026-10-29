import type { StoryOpDrop, StoryWriteProblem, SubmitStoryUpdate } from "#stories/write/contract";
import type { StoryOpAt, StoryPassContext, StoryUpdateValidation } from "#stories/write/types";
import { Array, HashSet, Option } from "effect";
import { budgetProblems } from "./budgets.ts";
import { citationProblems } from "./citations.ts";
import { deletionProblems } from "./deletions.ts";
import { factProblems } from "./facts.ts";
import { fixedTextProblems } from "./fixedText.ts";
import { ownershipDrops, ownershipProblems } from "./ownership.ts";
import { ownGateProblems } from "./ownGate.ts";
import { priorityProblems } from "./priority.ts";
import { proseProblems } from "./prose.ts";
import { quoteProblems } from "./quotes.ts";
import { runProblems } from "./runs.ts";
import { shapeProblems } from "./shape.ts";
import { speakerProblems } from "./speakers.ts";
import { voiceProblems } from "./voice.ts";
import { whereStandsProblems, withoutEmptyWhereStands } from "./whereStands.ts";

export { finalizeVoice } from "./voice.ts";

const REPAIR_ONLY_KINDS: ReadonlyArray<StoryWriteProblem["kind"]> = ["voice", "whereStands"];

const repairOnly = ({ kind }: StoryWriteProblem) => Array.contains(REPAIR_ONLY_KINDS, kind);

const indexesOf = (problems: ReadonlyArray<StoryWriteProblem>) =>
  HashSet.fromIterable(
    Array.filterMap(problems, (problem) =>
      repairOnly(problem) ? Option.none() : Option.fromNullable(problem.opIndex),
    ),
  );

export const settleBudgets = (
  ctx: StoryPassContext,
  ops: ReadonlyArray<StoryOpAt>,
): ReadonlyArray<StoryOpAt> => {
  const unsettled = indexesOf(budgetProblems(ctx, ops));

  return HashSet.size(unsettled) === 0
    ? ops
    : settleBudgets(
        ctx,
        Array.filter(ops, ({ index }) => !HashSet.has(unsettled, index)),
      );
};

export const validateUpdate = (
  ctx: StoryPassContext,
  update: SubmitStoryUpdate,
): StoryUpdateValidation => {
  const submitted = Array.map(update.ops, (op, index) => ({ index, op }));
  const owned = ownershipDrops(ctx, submitted);
  const dropped = HashSet.fromIterable(Array.map(owned, ({ opIndex }) => opIndex));
  const kept = Array.filter(submitted, ({ index }) => !HashSet.has(dropped, index));

  const problems = [
    ...shapeProblems(update, kept),
    ...ownershipProblems(ctx, kept),
    ...citationProblems(ctx, kept),
    ...ownGateProblems(ctx, kept),
    ...priorityProblems(ctx, kept),
    ...budgetProblems(ctx, kept),
    ...deletionProblems(ctx, kept),
    ...factProblems(ctx, kept),
    ...fixedTextProblems(ctx, kept),
    ...proseProblems(ctx, kept),
    ...quoteProblems(ctx, kept),
    ...runProblems(ctx, kept),
    ...speakerProblems(ctx, kept),
    ...whereStandsProblems(ctx, kept),
    ...voiceProblems(update, kept),
  ];

  const invalid = indexesOf(problems);
  const valid = Array.filter(kept, ({ index }) => !HashSet.has(invalid, index));
  const settled = settleBudgets(ctx, valid);
  const accepted = HashSet.fromIterable(Array.map(settled, ({ index }) => index));
  const unsettled = Array.filterMap(valid, ({ index }) =>
    Option.liftPredicate(
      { opIndex: index, reason: "budgetAfterDrops" } satisfies StoryOpDrop,
      () => !HashSet.has(accepted, index),
    ),
  );

  return {
    ops: Array.map(settled, (at) => withoutEmptyWhereStands(ctx, at).op),
    problems: Array.dedupeWith(
      problems,
      (left, right) => left.opIndex === right.opIndex && left.message === right.message,
    ),
    drops: [...owned, ...unsettled],
  };
};
