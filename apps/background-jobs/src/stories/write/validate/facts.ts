import type { StoryPhase } from "@reintersect/effect/schema";
import type { StoryOpAt, StoryPassContext } from "#stories/write/types";
import { Array, Option, pipe } from "effect";
import { storyOpCites } from "#stories/write/ops";
import { opProblem, quoted } from "./problem.ts";

const DONE_EVIDENCE = "a cited status change to done or a cited Decision";

const DECISION_PHASES: ReadonlyArray<StoryPhase> = ["doing", "done"];

const STATED_NUMBER = /[-−]?\d+(?:[,  ]\d{3})*(?:\.\d+)?/g;

const NUMBER_SEPARATORS = /[,  ]/g;

const SAME_NUMBER_TOLERANCE = 1e-9;

const statedNumbers = (excerpt: string) =>
  Array.map(Array.fromIterable(excerpt.matchAll(STATED_NUMBER)), ([stated]) =>
    Number(stated.replace(NUMBER_SEPARATORS, "").replace("−", "-")),
  );

const statusProblems = (ctx: StoryPassContext, at: StoryOpAt) => {
  if (at.op.kind !== "SetStatus") return [];

  const { phase, waitingOn } = at.op;
  const cited = Array.filterMap(storyOpCites(at.op), (key) =>
    Option.fromNullable(ctx.evidence.get(key)),
  );
  const citedStatusPhases = Array.filterMap(cited, ({ kind, phase: changedTo }) =>
    Option.filter(Option.fromNullable(changedTo), () => kind === "statusChange"),
  );
  const decisionCited = Array.some(cited, ({ kind }) => kind === "decision");
  const supportedPhases = Array.dedupe([
    ...ctx.sourcePhases,
    ...citedStatusPhases,
    ...(decisionCited ? DECISION_PHASES : []),
  ]);
  const doneBacked =
    decisionCited ||
    Array.some(
      cited,
      ({ kind, phase: changedTo }) => kind === "statusChange" && changedTo === "done",
    );

  return [
    ...Array.filterMap(Array.dedupe(waitingOn), (memberId) =>
      Option.liftPredicate(
        opProblem({
          kind: "waitingOnUnknown",
          at,
          message: `waitingOn lists ${memberId}, who isn't among the waiting-on candidates.`,
        }),
        () => !ctx.waitingOnCandidates.has(memberId),
      ),
    ),
    ...Array.getSomes([
      Option.liftPredicate(
        opProblem({
          kind: "doneUncited",
          at,
          message: `done needs ${DONE_EVIDENCE}.`,
        }),
        () => phase === "done" && !doneBacked,
      ),
      Option.liftPredicate(
        opProblem({
          kind: "phaseUnsupported",
          at,
          message: `${phase} matches no source's phase (${Array.join(supportedPhases, ", ")}), no cited status change and no cited Decision. Pick the phase the evidence shows.`,
        }),
        () =>
          Array.isNonEmptyReadonlyArray(supportedPhases) && !Array.contains(supportedPhases, phase),
      ),
    ]),
  ];
};

const chartProblems = (ctx: StoryPassContext, at: StoryOpAt) => {
  if (at.op.kind !== "InsertChart" || at.op.data.source !== "evidence") return [];

  const { points, cite } = at.op.data;
  const stated = pipe(
    Array.filterMap(cite, (key) => Option.fromNullable(ctx.evidence.get(key))),
    Array.flatMap(({ excerpt }) => statedNumbers(excerpt)),
  );

  return Array.filterMap(points, ({ label, value }) =>
    Option.liftPredicate(
      opProblem({
        kind: "chartNumberUncited",
        at,
        message: `point ${quoted(label)} is ${value}, which no cited entry states. Chart only the numbers the cited evidence gives.`,
      }),
      () => !Array.some(stated, (number) => Math.abs(number - value) < SAME_NUMBER_TOLERANCE),
    ),
  );
};

export const factProblems = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) =>
  Array.flatMap(ops, (at) => [...statusProblems(ctx, at), ...chartProblems(ctx, at)]);
