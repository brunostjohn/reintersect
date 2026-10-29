import type { StoryRouteNeeds } from "#evals/stories/routes/types";
import type { StoryBakeOffStage } from "#evals/stories/runs/stages";
import type { StoryModelSuite } from "#evals/stories/types";
import { OpenRouterModels } from "@reintersect/effect/ai";
import { Array, Effect, Either, Option, Schema } from "effect";
import { parseEvalFlags } from "#evals/flags";
import { catalogFlag, decodeFlags, noPositionals } from "#evals/stories/commands/args";
import { StoriesEvalArgsError } from "#evals/stories/commands/run";
import {
  INTERACTIVE_SUITE_USAGE,
  LEAKS_SUITE_USAGE,
  LONGITUDINAL_SUITE_USAGE,
  parseInteractiveSuite,
  parseLeaksSuite,
  parseLongitudinalSuite,
  parseSnapshotSuite,
  parseThemesSuite,
  parseWriteSuite,
  SNAPSHOT_SUITE_USAGE,
  StoriesSuiteCommand,
  THEMES_SUITE_USAGE,
  WRITE_SUITE_USAGE,
} from "#evals/stories/commands/suiteArgs";
import { calibrateAdherence } from "#evals/stories/interactive/calibration";
import { interactiveLiveRun } from "#evals/stories/interactive/run";
import { leaksLiveRun } from "#evals/stories/leaks/liveRun";
import { longitudinalLiveRun } from "#evals/stories/longitudinal/run";
import { withStoryEvalRoutes } from "#evals/stories/routes/index";
import { listStoryEvalModels } from "#evals/stories/routes/listModels";
import {
  INTERACTIVE_STAGE,
  LEAKS_STAGE,
  LONGITUDINAL_WRITER_STAGE,
  THEME_JUDGE_STAGE,
  WRITER_STAGE,
} from "#evals/stories/runs/stages";
import { snapshotLabel } from "#evals/stories/snapshot/run";
import { snapshotThemesRun } from "#evals/stories/snapshot/themesRun";
import { themesLiveRun } from "#evals/stories/themes/run";
import { calibrateFaithfulness } from "#evals/stories/write/calibration";
import { writeLiveRun } from "#evals/stories/write/run";

export const STORIES_MODELS_USAGE =
  "models [--catalog=<file>] (inside pnpm stack exec: it reads the local claude and codex logins)";

const runSuiteCommand = (command: StoriesSuiteCommand) =>
  StoriesSuiteCommand.$match(command, {
    ThemesRun: themesLiveRun,
    WriteRun: writeLiveRun,
    WriteCalibrate: calibrateFaithfulness,
    LongitudinalRun: longitudinalLiveRun,
    InteractiveRun: interactiveLiveRun,
    InteractiveCalibrate: calibrateAdherence,
    LeaksRun: leaksLiveRun,
    SnapshotLabel: snapshotLabel,
    SnapshotRun: snapshotThemesRun,
  });

const stageNeeds = (stage: StoryBakeOffStage, model: Option.Option<string>) => ({
  tasks: stage.calls,
  judge: stage.judged,
  candidate: Option.map(model, (id) => ({ model: id, tasks: stage.tasks })),
});

const JUDGE_ONLY: StoryRouteNeeds = { tasks: [], judge: true, candidate: Option.none() };

const commandNeeds = (command: StoriesSuiteCommand) =>
  StoriesSuiteCommand.$match(command, {
    ThemesRun: ({ model }) => stageNeeds(THEME_JUDGE_STAGE, model),
    WriteRun: ({ model }) => stageNeeds(WRITER_STAGE, model),
    WriteCalibrate: () => JUDGE_ONLY,
    LongitudinalRun: ({ model }) => stageNeeds(LONGITUDINAL_WRITER_STAGE, model),
    InteractiveRun: ({ model }) => stageNeeds(INTERACTIVE_STAGE, model),
    InteractiveCalibrate: () => JUDGE_ONLY,
    LeaksRun: ({ model }) => stageNeeds(LEAKS_STAGE, model),
    SnapshotLabel: (): StoryRouteNeeds => ({
      tasks: ["label"],
      judge: true,
      candidate: Option.none(),
    }),
    SnapshotRun: (): StoryRouteNeeds => ({
      tasks: ["theme"],
      judge: false,
      candidate: Option.none(),
    }),
  });

type SuiteParser = (
  paths: ReadonlyArray<string>,
) => Option.Option<Either.Either<StoriesSuiteCommand, string>>;

const suiteCommand = (parse: SuiteParser) => (paths: ReadonlyArray<string>) =>
  Option.map(parse(paths), (parsed) =>
    Either.match(parsed, {
      onLeft: (message) => Effect.fail(new StoriesEvalArgsError({ message })),
      onRight: (command) =>
        runSuiteCommand(command).pipe(
          withStoryEvalRoutes({ choice: command.route, needs: commandNeeds(command) }),
          Effect.provide(OpenRouterModels.Default),
        ),
    }),
  );

export const STORY_MODEL_SUITES: ReadonlyArray<StoryModelSuite> = [
  { suite: "themes", usage: THEMES_SUITE_USAGE, command: suiteCommand(parseThemesSuite) },
  { suite: "write", usage: WRITE_SUITE_USAGE, command: suiteCommand(parseWriteSuite) },
  {
    suite: "longitudinal",
    usage: LONGITUDINAL_SUITE_USAGE,
    command: suiteCommand(parseLongitudinalSuite),
  },
  {
    suite: "interactive",
    usage: INTERACTIVE_SUITE_USAGE,
    command: suiteCommand(parseInteractiveSuite),
  },
  { suite: "leaks", usage: LEAKS_SUITE_USAGE, command: suiteCommand(parseLeaksSuite) },
  { suite: "snapshot", usage: SNAPSHOT_SUITE_USAGE, command: suiteCommand(parseSnapshotSuite) },
];

export const storyModelSuiteCommand = (command: string, paths: ReadonlyArray<string>) =>
  Option.flatMap(
    Array.findFirst(STORY_MODEL_SUITES, ({ suite }) => suite === command),
    (registered) => registered.command(paths),
  );

const ModelsFlagsSchema = Schema.Struct({ catalog: catalogFlag });

const storyModelsCommand = (command: string, paths: ReadonlyArray<string>) => {
  const { positionals, flags } = parseEvalFlags(paths);

  if (command !== "models") return Option.none();

  return Option.some(
    Either.match(
      Either.andThen(noPositionals(positionals, "models"), decodeFlags(ModelsFlagsSchema, flags)),
      {
        onLeft: (message) => Effect.fail(new StoriesEvalArgsError({ message })),
        onRight: ({ catalog }) => listStoryEvalModels(catalog),
      },
    ),
  );
};

export const storySubscriptionCommand = (command: string, paths: ReadonlyArray<string>) =>
  Option.orElse(storyModelsCommand(command, paths), () => storyModelSuiteCommand(command, paths));

export const STORY_MODEL_SUITE_USAGE = [
  STORIES_MODELS_USAGE,
  ...Array.map(STORY_MODEL_SUITES, ({ usage }) => usage),
];
