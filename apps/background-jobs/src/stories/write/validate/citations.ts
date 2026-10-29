import type { StoryOpAt, StoryPassContext } from "#stories/write/types";
import { Array, Option } from "effect";
import { storyOpCites, storyOpSentences } from "#stories/write/ops";
import { opProblem, quoted } from "./problem.ts";

interface CiteProblemOptions {
  readonly ctx: StoryPassContext;
  readonly at: StoryOpAt;
  readonly key: string;
}

const citeProblem = ({ ctx, at, key }: CiteProblemOptions) =>
  Option.match(Option.fromNullable(ctx.evidence.get(key)), {
    onNone: () =>
      Option.some(
        opProblem({
          kind: "unknownCite",
          at,
          message: `${key} isn't in the evidence table. Cite only listed keys, such as e3 or a1.`,
        }),
      ),
    onSome: ({ gate }) =>
      Option.liftPredicate(
        opProblem({
          kind: "uncoveredCite",
          at,
          message: `${key} comes from material that not everyone this pass writes for can see. Leave it out.`,
        }),
        () => !ctx.covered(gate),
      ),
  });

export const citationProblems = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) =>
  Array.flatMap(ops, (at) => [
    ...Array.filterMap(storyOpSentences(at.op), ({ text, cite }) =>
      Option.liftPredicate(
        opProblem({
          kind: "uncited",
          at,
          message: `${quoted(text)} cites nothing. Cite at least one evidence key.`,
        }),
        () => Array.isEmptyReadonlyArray(cite),
      ),
    ),
    ...Option.toArray(
      Option.liftPredicate(
        opProblem({
          kind: "uncited",
          at,
          message: "the chart's evidence cites nothing. Cite the entries that state its numbers.",
        }),
        () =>
          at.op.kind === "InsertChart" &&
          at.op.data.source === "evidence" &&
          Array.isEmptyReadonlyArray(at.op.data.cite),
      ),
    ),
    ...Array.filterMap(storyOpCites(at.op), (key) => citeProblem({ ctx, at, key })),
  ]);
