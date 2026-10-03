import type {
  SlackTitleRunArtifact,
  SlackTitleRunFailure,
  SlackTitleRunResult,
} from "#evals/slack/types";
import { FileSystem, Path } from "@effect/platform";
import { Array, Clock, ConfigProvider, Duration, Effect, Option } from "effect";
import { readSlackTitleFixtures, scoreSlackTitleRun } from "#evals/slack/titleCorpus";
import { SLACK_IMPORT_TITLE_PROMPT_VERSION } from "#slackImport/titleVoice";
import { generateVoiceTitle } from "#slackImport/titleVoiceModel";

const RUN_CONCURRENCY = 4;

const DEFAULT_ARTIFACT_DIRECTORY = "../../.claude/experiments/slack-title";

const TITLE_MODEL_CONFIG = "AI_SLACK_IMPORT_TITLE_MODEL";

interface RunSlackTitleEvalOptions {
  readonly directory: string;
  readonly runs: number;
  readonly model: Option.Option<string>;
  readonly out: Option.Option<string>;
}

export const runSlackTitleEval = Effect.fn("evals.slack.titles.run")(function* ({
  directory,
  runs,
  model,
  out,
}: RunSlackTitleEvalOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const environment = yield* Effect.configProviderWith(Effect.succeed);

  const fixtures = yield* readSlackTitleFixtures(directory);
  const startedAtMs = yield* Clock.currentTimeMillis;
  const configProvider = Option.match(model, {
    onNone: () => environment,
    onSome: (id) =>
      ConfigProvider.fromMap(new Map([[TITLE_MODEL_CONFIG, id]])).pipe(
        ConfigProvider.orElse(() => environment),
      ),
  });
  const attempts = Array.flatMap(fixtures, (named) =>
    Array.map(Array.range(1, runs), (run) => ({ named, run })),
  );
  const outcomes = yield* Effect.forEach(
    attempts,
    ({ named, run }) =>
      generateVoiceTitle({ postId: `eval-${named.name}-${run}`, input: named.fixture.input }).pipe(
        Effect.timed,
        Effect.map(
          ([duration, generated]): SlackTitleRunResult => ({
            fixture: named.name,
            run,
            model: generated.model,
            attempts: generated.attempts,
            firstViolations: generated.firstViolations,
            candidate: generated.candidate,
            accepted: Option.isSome(generated.title),
            durationMs: Duration.toMillis(duration),
          }),
        ),
        Effect.mapError(
          (error): SlackTitleRunFailure => ({ fixture: named.name, run, error: error._tag }),
        ),
        Effect.either,
      ),
    { concurrency: RUN_CONCURRENCY },
  ).pipe(Effect.withConfigProvider(configProvider));
  const [failures, results] = Array.partitionMap(outcomes, (outcome) => outcome);
  const artifact: SlackTitleRunArtifact = {
    mode: "titles-run",
    createdAt: new Date(startedAtMs).toISOString(),
    promptVersion: SLACK_IMPORT_TITLE_PROMPT_VERSION,
    runs,
    results,
    failures,
  };
  const artifactPath = Option.getOrElse(out, () =>
    path.join(DEFAULT_ARTIFACT_DIRECTORY, `run-${startedAtMs}.json`),
  );

  yield* fileSystem.makeDirectory(path.dirname(artifactPath), { recursive: true });
  yield* fileSystem.writeFileString(artifactPath, JSON.stringify(artifact, null, 2));

  return {
    mode: "titles-run" as const,
    artifactPath,
    ...scoreSlackTitleRun({ artifact, fixtures }),
  };
});
