import type {
  SlackProposalRunFailure,
  SlackTitleRunArtifact,
  SlackTitleRunResult,
} from "#evals/slack/types";
import { FileSystem, Path } from "@effect/platform";
import { Array, Clock, Effect, Option } from "effect";
import { readSlackTitleFixtures, scoreSlackTitleRun } from "#evals/slack/titleCorpus";
import { SLACK_IMPORT_TITLE_PROMPT_VERSION } from "#slackImport/titleVoice";
import { generateVoiceTitle } from "#slackImport/titleVoiceModel";

const RUN_CONCURRENCY = 4;

const DEFAULT_ARTIFACT_DIRECTORY = ".claude/experiments/slack-title";

interface RunSlackTitleEvalOptions {
  readonly directory: string;
  readonly runs: number;
  readonly out: Option.Option<string>;
}

export const runSlackTitleEval = Effect.fn("evals.slack.titles.run")(function* ({
  directory,
  runs,
  out,
}: RunSlackTitleEvalOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const fixtures = yield* readSlackTitleFixtures(directory);
  const startedAtMs = yield* Clock.currentTimeMillis;
  const attempts = Array.flatMap(fixtures, (named) =>
    Array.map(Array.range(1, runs), (run) => ({ named, run })),
  );
  const outcomes = yield* Effect.forEach(
    attempts,
    ({ named, run }) =>
      generateVoiceTitle({ postId: `eval-${named.name}-${run}`, input: named.fixture.input }).pipe(
        Effect.map(
          (generated): SlackTitleRunResult => ({
            fixture: named.name,
            run,
            model: generated.model,
            attempts: generated.attempts,
            firstViolations: generated.firstViolations,
            candidate: generated.candidate,
            accepted: Option.isSome(generated.title),
          }),
        ),
        Effect.mapError(
          (error): SlackProposalRunFailure => ({ fixture: named.name, run, error: error._tag }),
        ),
        Effect.either,
      ),
    { concurrency: RUN_CONCURRENCY },
  );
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
