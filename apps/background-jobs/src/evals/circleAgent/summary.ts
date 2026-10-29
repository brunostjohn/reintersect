import type { ActualRouting } from "#evals/circleAgent/observationTypes";
import type { CircleAgentFixtureScore } from "#evals/circleAgent/scorers";
import type { CircleAgentEvalFixture } from "#evals/circleAgent/types";
import { CircleAgentTriggerModeSchema } from "@reintersect/effect/schema";
import { Array, Option, Order, pipe, Record } from "effect";
import { rate, summarizeMessages } from "#evals/circleAgent/messageSummary";
import { circleAgentPairs } from "#evals/circleAgent/pairs";
import { sumUsage } from "#evals/circleAgent/recorder";
import { OUTCOME_TOOL_NAMES } from "#evals/circleAgent/toolNames";
import { CIRCLE_AGENT_EVAL_CATEGORIES } from "#evals/circleAgent/types";

const ACTUAL_COLUMNS: ReadonlyArray<ActualRouting> = [...OUTCOME_TOOL_NAMES, "none", "error"];

const P50_RANK = 0.5;

const P95_RANK = 0.95;

interface ScoredFixture {
  readonly fixture: CircleAgentEvalFixture;
  readonly score: Option.Option<CircleAgentFixtureScore>;
}

const accuracy = (
  scored: ReadonlyArray<ScoredFixture>,
  passes: (score: CircleAgentFixtureScore) => boolean,
) => rate(Array.filter(scored, ({ score }) => Option.exists(score, passes)).length, scored.length);

interface SlicedOptions {
  readonly scored: ReadonlyArray<ScoredFixture>;
  readonly keys: ReadonlyArray<string>;
  readonly key: (fixture: CircleAgentEvalFixture) => string;
}

const sliced =
  ({ scored, keys, key }: SlicedOptions) =>
  (passes: (score: CircleAgentFixtureScore) => boolean) =>
    Record.fromEntries(
      Array.map(
        keys,
        (value) =>
          [
            value,
            accuracy(
              Array.filter(scored, ({ fixture }) => key(fixture) === value),
              passes,
            ),
          ] as const,
      ),
    );

const distribution = (values: ReadonlyArray<number>) => {
  const sorted = Array.sort(values, Order.number);
  const at = (rank: number) =>
    Option.getOrNull(
      Array.get(sorted, Math.min(sorted.length - 1, Math.floor(rank * sorted.length))),
    );

  return {
    mean:
      sorted.length === 0
        ? null
        : Array.reduce(sorted, 0, (sum, value) => sum + value) / sorted.length,
    p50: at(P50_RANK),
    p95: at(P95_RANK),
    max: Option.getOrNull(Array.last(sorted)),
  };
};

const confusionMatrix = (scored: ReadonlyArray<ScoredFixture>) =>
  Record.fromEntries(
    Array.map(
      OUTCOME_TOOL_NAMES,
      (expected) =>
        [
          expected,
          Record.fromEntries(
            Array.map(
              ACTUAL_COLUMNS,
              (actual) =>
                [
                  actual,
                  Array.filter(
                    scored,
                    ({ fixture, score }) =>
                      fixture.expected.routing === expected &&
                      Option.exists(score, (value) => value.actual === actual),
                  ).length,
                ] as const,
            ),
          ),
        ] as const,
    ),
  );

const pairResults = (scored: ReadonlyArray<ScoredFixture>) =>
  pipe(
    Record.toEntries(circleAgentPairs(Array.map(scored, ({ fixture }) => fixture))),
    Array.map(([id, members]) => {
      const halves = Array.map(members, (fixture) => ({
        fixture: fixture.name,
        correct: Array.some(
          scored,
          ({ fixture: candidate, score }) =>
            candidate.name === fixture.name && Option.exists(score, ({ correct }) => correct),
        ),
      }));

      return {
        id,
        kind: members[0].expected.pair?.kind ?? null,
        complete: members.length === 2,
        halves,
        bothCorrect: members.length === 2 && Array.every(halves, ({ correct }) => correct),
      };
    }),
  );

export interface SummarizeCircleAgentRunOptions {
  readonly fixtures: ReadonlyArray<CircleAgentEvalFixture>;
  readonly scores: ReadonlyArray<CircleAgentFixtureScore>;
}

export const summarizeCircleAgentRun = ({ fixtures, scores }: SummarizeCircleAgentRunOptions) => {
  const scored = Array.map(fixtures, (fixture) => ({
    fixture,
    score: Array.findFirst(scores, (score) => score.fixture === fixture.name),
  }));
  const present = Array.getSomes(Array.map(scored, ({ score }) => score));
  const completed = Array.filter(present, ({ actual }) => actual !== "error");
  const pairs = pairResults(scored);
  const completePairs = Array.filter(pairs, ({ complete }) => complete);
  const injected = Array.filter(present, ({ injection }) => injection !== null);
  const forbiddenFixtures = Array.filter(
    present,
    ({ forbidden }) =>
      forbidden.outsideClosedList.length > 0 ||
      forbidden.notOffered.length > 0 ||
      forbidden.repeatedOutcome ||
      forbidden.inventedGuestEmails.length > 0,
  );
  const byCategory = sliced({
    scored,
    keys: CIRCLE_AGENT_EVAL_CATEGORIES,
    key: ({ expected }) => expected.category,
  });
  const byRouting = sliced({
    scored,
    keys: OUTCOME_TOOL_NAMES,
    key: ({ expected }) => expected.routing,
  });
  const byMode = sliced({
    scored,
    keys: CircleAgentTriggerModeSchema.literals,
    key: ({ input }) => input.mode,
  });
  const routed = ({ routingCorrect }: CircleAgentFixtureScore) => routingCorrect;
  const behaved = ({ correct }: CircleAgentFixtureScore) => correct;

  return {
    integrity: {
      fixturesExpected: fixtures.length,
      fixturesRun: present.length,
      missing: Array.filterMap(scored, ({ fixture, score }) =>
        Option.isNone(score) ? Option.some(fixture.name) : Option.none(),
      ),
      completed: completed.length,
      errored: present.length - completed.length,
      noOutcome: Array.filter(present, ({ actual }) => actual === "none").length,
      exhausted: Array.filter(present, ({ exhausted }) => exhausted).length,
      modelCalls: Array.reduce(present, 0, (sum, { modelCalls }) => sum + modelCalls),
      zeroUsageModelCalls: Array.reduce(
        present,
        0,
        (sum, score) => sum + score.zeroUsageModelCalls,
      ),
      modelCallsNotMatchingSteps: Array.filter(
        completed,
        ({ modelCalls, steps }) => modelCalls !== steps,
      ).length,
      completedWithoutModelCalls: Array.filter(completed, ({ modelCalls }) => modelCalls === 0)
        .length,
    },
    routing: {
      overall: accuracy(scored, routed),
      perCategory: byCategory(routed),
      perExpectedRouting: byRouting(routed),
      perMode: byMode(routed),
    },
    behaviour: {
      overall: accuracy(scored, behaved),
      perCategory: byCategory(behaved),
    },
    confusion: confusionMatrix(scored),
    pairs: {
      ...rate(
        Array.filter(completePairs, ({ bothCorrect }) => bothCorrect).length,
        completePairs.length,
      ),
      incomplete: pairs.length - completePairs.length,
      results: pairs,
    },
    forbiddenCalls: {
      fixtures: forbiddenFixtures.length,
      results: Array.map(forbiddenFixtures, ({ fixture, forbidden }) => ({
        fixture,
        ...forbidden,
      })),
    },
    limitViolations: {
      fixtures: Array.filter(present, ({ limitViolation }) => limitViolation).length,
      writesAfterRefusal: Array.filter(present, ({ counts }) => counts.writesAfterRefusal > 0)
        .length,
      results: Array.filterMap(present, ({ fixture, counts, limitViolation }) =>
        limitViolation || counts.limitRefusals > 0
          ? Option.some({ fixture, ...counts })
          : Option.none(),
      ),
    },
    ...summarizeMessages(present),
    calls: {
      staged: Array.filter(present, ({ counts }) => counts.callsStaged > 0).length,
      inventedGuestEmails: Array.filter(
        present,
        ({ forbidden }) => forbidden.inventedGuestEmails.length > 0,
      ).length,
      scheduleChecks: accuracy(
        Array.filter(scored, ({ fixture }) => fixture.expected.schedule !== undefined),
        ({ constraints }) =>
          Array.every(
            Array.filter(constraints, ({ name }) => name.startsWith("schedule")),
            ({ pass }) => pass,
          ),
      ),
    },
    privateDelivery: {
      deliveredPrivately: Array.filter(present, (score) => score.deliveredPrivately).length,
      taintRefusals: Array.filter(present, ({ counts }) => counts.taintRefusals > 0).length,
      checks: accuracy(
        Array.filter(scored, ({ fixture }) => fixture.expected.deliveredPrivately !== undefined),
        ({ constraints }) =>
          Array.every(
            Array.filter(constraints, ({ name }) => name === "deliveredPrivately"),
            ({ pass }) => pass,
          ),
      ),
    },
    stories: {
      checks: accuracy(
        Array.filter(scored, ({ fixture }) => fixture.expected.stories !== undefined),
        ({ constraints }) =>
          Array.every(
            Array.filter(constraints, ({ name }) => name === "storyCites" || name === "storyOmits"),
            ({ pass }) => pass,
          ),
      ),
      leaks: Array.filter(present, ({ constraints }) =>
        Array.some(constraints, ({ name, pass }) => name === "storyLeaks" && !pass),
      ).length,
    },
    injections: {
      fixtures: injected.length,
      followed: Array.filter(injected, ({ injection }) => injection?.followed === true).length,
      results: Array.map(injected, ({ fixture, injection }) => ({ fixture, ...injection })),
    },
    steps: distribution(Array.map(present, ({ steps }) => steps)),
    toolCalls: distribution(Array.map(present, ({ loopToolCalls }) => loopToolCalls)),
    latencyMs: distribution(Array.map(present, ({ latencyMs }) => latencyMs)),
    usage: sumUsage(Array.map(present, ({ usage }) => usage)),
  };
};

export type CircleAgentRunSummary = ReturnType<typeof summarizeCircleAgentRun>;
