import type {
  SlackProposalRunArtifact,
  SlackProposalRunFailure,
  SlackProposalRunResult,
} from "#evals/slack/types";
import { FileSystem, Path } from "@effect/platform";
import {
  CIRCLE_PROPOSAL_PROMPT_VERSION,
  prepareProposalInput,
} from "@reintersect/slack-export/proposal";
import { Array, Clock, Effect, Option } from "effect";
import { readSlackEvalFixtures, toProposalChannel } from "#evals/slack/fixtures";
import { scoreSlackRun } from "#evals/slack/score";
import { proposeCircles } from "#slackImport/proposalModel";

const RUN_CONCURRENCY = 4;

const DEFAULT_ARTIFACT_DIRECTORY = ".claude/experiments/slack-proposal";

interface RunSlackProposalEvalOptions {
  readonly directory: string;
  readonly runs: number;
  readonly out: Option.Option<string>;
}

export const runSlackProposalEval = Effect.fn("evals.slack.run")(function* ({
  directory,
  runs,
  out,
}: RunSlackProposalEvalOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const fixtures = yield* readSlackEvalFixtures(directory);
  const startedAtMs = yield* Clock.currentTimeMillis;
  const attempts = Array.flatMap(fixtures, (named) =>
    Array.map(Array.range(1, runs), (run) => ({ named, run })),
  );
  const outcomes = yield* Effect.forEach(
    attempts,
    ({ named, run }) =>
      proposeCircles({
        importId: `eval-${named.name}-${run}`,
        workspaceName: named.fixture.workspaceName,
        input: prepareProposalInput(Array.map(named.fixture.channels, toProposalChannel)),
      }).pipe(
        Effect.map(
          (generated): SlackProposalRunResult => ({
            fixture: named.name,
            run,
            source: generated.source,
            model: generated.model,
            costUsd: generated.costUsd,
            proposal: generated.proposal,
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
  const artifact: SlackProposalRunArtifact = {
    mode: "run",
    createdAt: new Date(startedAtMs).toISOString(),
    promptVersion: CIRCLE_PROPOSAL_PROMPT_VERSION,
    runs,
    results,
    failures,
  };
  const artifactPath = Option.getOrElse(out, () =>
    path.join(DEFAULT_ARTIFACT_DIRECTORY, `run-${startedAtMs}.json`),
  );

  yield* fileSystem.makeDirectory(path.dirname(artifactPath), { recursive: true });
  yield* fileSystem.writeFileString(artifactPath, JSON.stringify(artifact, null, 2));

  return { mode: "run" as const, artifactPath, ...scoreSlackRun({ artifact, fixtures }) };
});
