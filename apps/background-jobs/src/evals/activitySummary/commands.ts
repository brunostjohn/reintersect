import { Array, Console, Effect, Option } from "effect";
import {
  ACTIVITY_SUMMARY_MODEL,
  ACTIVITY_SUMMARY_PROMPT_NAME,
  ACTIVITY_SUMMARY_PROMPT_VERSION,
  ActivitySummaryOutputSchema,
} from "#activity/summary/prompt";
import { generateObject } from "#ai";
import { evalCorpusConcurrency } from "#evals/corpus";
import { scoreActivitySummary } from "./score";
import {
  fixtureBudget,
  fixturePrompt,
  readActivitySummaryFixtures,
  validateActivitySummaryCorpus,
} from "./validate";

export const ACTIVITY_SUMMARY_EVAL_USAGE =
  "activity-summary: validate <directory> | run <directory>";

const printJson = (value: unknown) => Console.log(JSON.stringify(value, null, 2));

const runCorpus = (directory: string) =>
  Effect.gen(function* () {
    const fixtures = yield* readActivitySummaryFixtures(directory);
    const concurrency = yield* evalCorpusConcurrency;
    const planned = Array.filter(fixtures, ({ value }) => fixtureBudget(value) === "generate");

    const results = yield* Effect.forEach(
      planned,
      ({ name, value }) =>
        generateObject({
          model: ACTIVITY_SUMMARY_MODEL,
          prompt: fixturePrompt(value),
          schema: ActivitySummaryOutputSchema,
          reasoningEffort: "low",
          observability: {
            spanName: "activity_row_summary_eval",
            prompt: {
              name: ACTIVITY_SUMMARY_PROMPT_NAME,
              version: ACTIVITY_SUMMARY_PROMPT_VERSION,
            },
          },
        }).pipe(
          Effect.map(({ value: output }) => ({
            fixture: name,
            completed: true as const,
            summary: output.summary,
            score: scoreActivitySummary(value, output.summary),
          })),
          Effect.catchAll((error) =>
            Effect.succeed({ fixture: name, completed: false as const, error: String(error) }),
          ),
        ),
      { concurrency },
    );

    return {
      mode: "run" as const,
      directory,
      model: ACTIVITY_SUMMARY_MODEL,
      integrity: {
        fixtures: fixtures.length,
        planned: planned.length,
        skippedByBudget: fixtures.length - planned.length,
        completed: Array.filter(results, ({ completed }) => completed).length,
      },
      results,
    };
  });

export const activitySummaryCommandWithoutModel = (command: string, paths: readonly string[]) => {
  const [directory] = paths;

  if (command === "validate" && directory !== undefined) {
    return Option.some(validateActivitySummaryCorpus(directory).pipe(Effect.flatMap(printJson)));
  }

  return Option.none();
};

export const activitySummaryCommandWithModel = (command: string, paths: readonly string[]) => {
  const [directory] = paths;

  if (command === "run" && directory !== undefined) {
    return Option.some(runCorpus(directory).pipe(Effect.flatMap(printJson)));
  }

  return Option.none();
};
