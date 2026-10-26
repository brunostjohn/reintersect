import type { ActivitySummaryEvalFixture } from "./fixture";
import { Array, Duration, Effect } from "effect";
import { activitySummaryBudgetOf } from "#activity/summary/budget";
import { ACTIVITY_SUMMARY_MAX_ITEMS, activitySummaryPrompt } from "#activity/summary/prompt";
import { readJsonFixture, readNumberedFixtures } from "#evals/corpus";
import { ActivitySummaryEvalFixtureSchema } from "./fixture";

export const EVAL_SUMMARY_LIMITS = { cap: 5, minInterval: Duration.minutes(10) };

const NOW = Duration.toMillis(Duration.days(30));

export const readActivitySummaryFixtures = (directory: string) =>
  readNumberedFixtures(directory, (path) =>
    readJsonFixture(path, ActivitySummaryEvalFixtureSchema),
  );

export const fixtureBudget = ({ budget }: ActivitySummaryEvalFixture) =>
  activitySummaryBudgetOf({
    ...EVAL_SUMMARY_LIMITS,
    generationCount: budget.generationCount,
    lastSummaryAt:
      budget.minutesSinceLastSummary === null
        ? null
        : NOW - Duration.toMillis(Duration.minutes(budget.minutesSinceLastSummary)),
    now: NOW,
  });

export const fixturePrompt = (fixture: ActivitySummaryEvalFixture) =>
  activitySummaryPrompt({
    subjectKind: fixture.subjectKind,
    title: fixture.title,
    previousSummary: fixture.previousSummary,
    items: Array.takeRight(fixture.items, ACTIVITY_SUMMARY_MAX_ITEMS),
  });

const validateFixture = (name: string, fixture: ActivitySummaryEvalFixture) => {
  const source = [
    fixture.previousSummary ?? "",
    ...Array.map(fixture.items, ({ text }) => text),
  ].join("\n");
  const budget = fixtureBudget(fixture);
  const prompt = fixturePrompt(fixture);

  return {
    fixture: name,
    budget,
    budgetMatchesExpectation: (budget === "generate") === fixture.expected.generates,
    items: fixture.items.length,
    promptCharacters: prompt.length,
    promptHasEmDash: prompt.includes("—"),
    ungroundedMentions: Array.filter(
      fixture.expected.mentions,
      (term) => !source.toLowerCase().includes(term.toLowerCase()),
    ),
  };
};

export const validateActivitySummaryCorpus = (directory: string) =>
  Effect.map(readActivitySummaryFixtures(directory), (fixtures) => ({
    mode: "validate" as const,
    directory,
    diagnostic: { modelCalls: 0 as const },
    fixtures: Array.map(fixtures, ({ name, value }) => validateFixture(name, value)),
  }));
