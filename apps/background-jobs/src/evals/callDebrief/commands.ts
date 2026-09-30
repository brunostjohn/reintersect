import type { CallDebriefEvalFixture } from "./fixture";
import { Array, Console, Effect, Option } from "effect";
import { draftCallDebrief } from "#calls/debrief/draft";
import { callDebriefModel, openRouterCallDebriefGenerate } from "#calls/debrief/model";
import { evalCorpusConcurrency } from "#evals/corpus";
import { parseEvalFlags } from "#evals/flags";
import { fixtureDebriefContext } from "./fixture";
import { CallDebriefJudge, judgeDebriefLines } from "./judge";
import { aggregateDebriefRuns, draftLines, scoreDebriefRun } from "./score";
import { readCallDebriefFixtures, validateCallDebriefCorpus } from "./validate";

export const CALL_DEBRIEF_EVAL_USAGE =
  "call-debrief: validate <directory> | run <directory> [--runs=n]";

const MAX_RUNS = 5;

const printJson = (value: unknown) => Console.log(JSON.stringify(value, null, 2));

interface RunVariantOptions {
  readonly name: string;
  readonly fixture: CallDebriefEvalFixture;
  readonly consistencyEnabled: boolean;
  readonly run: number;
  readonly model: string;
}

const runVariant = ({ name, fixture, consistencyEnabled, run, model }: RunVariantOptions) =>
  Effect.gen(function* () {
    const context = fixtureDebriefContext(fixture, consistencyEnabled);
    const recapBefore = JSON.stringify(context.summary);

    const draft = yield* draftCallDebrief({
      context,
      generate: openRouterCallDebriefGenerate(model),
    });
    const score = scoreDebriefRun({
      fixture,
      consistencyEnabled,
      draft,
      recapBefore,
      recapAfter: JSON.stringify(context.summary),
    });
    const judged = yield* judgeDebriefLines(draftLines(draft));

    return {
      fixture: name,
      consistencyEnabled,
      run,
      completed: true as const,
      score,
      ...judged,
      output:
        draft.status === "drafted"
          ? {
              wire: draft.generation.value,
              debrief: Option.getOrNull(draft.validation.debrief),
              drops: draft.validation.drops,
              usage: {
                inputTokens: draft.generation.inputTokens,
                outputTokens: draft.generation.outputTokens,
                costUsd: draft.generation.costUsd,
              },
            }
          : null,
    };
  }).pipe(
    Effect.catchAll((error) =>
      Effect.succeed({
        fixture: name,
        consistencyEnabled,
        run,
        completed: false as const,
        error: String(error),
      }),
    ),
  );

const runCorpus = (directory: string, runs: number) =>
  Effect.gen(function* () {
    const fixtures = yield* readCallDebriefFixtures(directory);
    const concurrency = yield* evalCorpusConcurrency;
    const model = yield* callDebriefModel;
    const judge = yield* CallDebriefJudge;

    const plan = Array.flatMap(fixtures, ({ name, value }) =>
      Array.flatMap(value.consistencyVariants, (consistencyEnabled) =>
        Array.makeBy(runs, (index) => ({
          name,
          fixture: value,
          consistencyEnabled,
          run: index + 1,
          model,
        })),
      ),
    );
    const results = yield* Effect.forEach(plan, runVariant, { concurrency });
    const completed = Array.filterMap(results, (result) =>
      result.completed ? Option.some(result) : Option.none(),
    );

    return {
      mode: "run" as const,
      directory,
      model,
      judgeModel: judge.model,
      integrity: {
        fixtures: fixtures.length,
        runsPlanned: plan.length,
        completed: completed.length,
        failed: results.length - completed.length,
      },
      summary: aggregateDebriefRuns(completed),
      results,
    };
  }).pipe(Effect.provide(CallDebriefJudge.Default));

export const callDebriefCommandWithoutModel = (command: string, paths: readonly string[]) => {
  const [directory] = paths;

  if (command === "validate" && directory !== undefined) {
    return Option.some(validateCallDebriefCorpus(directory).pipe(Effect.flatMap(printJson)));
  }

  return Option.none();
};

export const callDebriefCommandWithModel = (command: string, paths: readonly string[]) => {
  const { flags, positionals } = parseEvalFlags(paths);
  const [directory] = positionals;
  const runs = Math.min(Math.max(Number(flags.get("runs") ?? "1") || 1, 1), MAX_RUNS);

  if (command === "run" && directory !== undefined) {
    return Option.some(runCorpus(directory, runs).pipe(Effect.flatMap(printJson)));
  }

  return Option.none();
};
