import { Array, Effect, Either, Match, Option } from "effect";
import {
  parseStoriesCommand,
  STORIES_FREE_USAGE,
  StoriesCommand,
} from "#evals/stories/commands/args";
import { leaksLens, StoriesEvalArgsError, validateCorpora } from "#evals/stories/commands/run";
import { estimateStorySuite } from "#evals/stories/estimate/index";
import { staticEstimateModels } from "#evals/stories/estimate/models";
import { interactiveDryRun } from "#evals/stories/interactive/run";
import { longitudinalDryRun } from "#evals/stories/longitudinal/run";
import { compareStoryRuns } from "#evals/stories/runs/compare";
import { snapshotPlant } from "#evals/stories/snapshot/run";
import { STORY_MODEL_SUITE_USAGE } from "#evals/stories/suites";
import { themesDryRun } from "#evals/stories/themes/run";
import { writeDryRun } from "#evals/stories/write/run";

export const STORIES_EVAL_USAGE = `stories: ${Array.join([STORIES_FREE_USAGE, ...STORY_MODEL_SUITE_USAGE], " | ")}`;

const runCommand = (command: StoriesCommand) =>
  StoriesCommand.$match(command, {
    Validate: ({ seeds }) => validateCorpora(seeds),
    Estimate: ({ suite, seeds, runs, provider, concurrency, catalogPath }) =>
      estimateStorySuite({
        suite,
        seeds,
        runs,
        concurrency,
        catalogPath,
        models: staticEstimateModels({ suite, provider }),
      }),
    LeaksLens: ({ seeds }) => leaksLens(seeds),
    DryRun: ({ suite, seeds }) =>
      Match.value(suite).pipe(
        Match.when("themes", () => themesDryRun({ seeds })),
        Match.when("write", () => writeDryRun({ seeds })),
        Match.when("longitudinal", () => longitudinalDryRun({ seeds })),
        Match.when("interactive", () => interactiveDryRun({ seeds })),
        Match.exhaustive,
      ),
    SnapshotPlant: snapshotPlant,
    Compare: ({ paths }) => compareStoryRuns(paths),
  });

export const storiesCommandWithoutModel = (command: string, paths: readonly string[]) =>
  Option.map(parseStoriesCommand(command, paths), (parsed) =>
    Either.match(parsed, {
      onLeft: (message) => Effect.fail(new StoriesEvalArgsError({ message })),
      onRight: runCommand,
    }),
  );
