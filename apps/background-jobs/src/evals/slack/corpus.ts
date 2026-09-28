import { Array, Effect } from "effect";
import { EvalCorpusError, readJsonFixture } from "#evals/corpus";
import { readSlackEvalFixtures } from "#evals/slack/fixtures";
import { inspectSlackFixture, scoreSlackRun } from "#evals/slack/score";
import { SlackProposalRunArtifactSchema } from "#evals/slack/types";

export const validateSlackCorpus = Effect.fn("evals.slack.validate")(function* (directory: string) {
  const fixtures = yield* readSlackEvalFixtures(directory);

  const duplicated = Array.filter(fixtures, ({ fixture }) => {
    const ids = Array.map(fixture.channels, ({ slackChannelId }) => slackChannelId);

    return Array.dedupe(ids).length !== ids.length;
  });

  if (Array.isNonEmptyReadonlyArray(duplicated)) {
    return yield* new EvalCorpusError({
      message: `Duplicate channel ids in ${Array.join(
        Array.map(duplicated, ({ name }) => name),
        ", ",
      )}`,
    });
  }

  const inspected = Array.map(fixtures, (named) => ({
    fixture: named.name,
    ...inspectSlackFixture(named).integrity,
  }));
  const withoutCandidates = Array.filter(inspected, ({ candidates }) => candidates === 0);

  if (Array.isNonEmptyReadonlyArray(withoutCandidates)) {
    return yield* new EvalCorpusError({
      message: `No proposal candidates in ${Array.join(
        Array.map(withoutCandidates, ({ fixture }) => fixture),
        ", ",
      )}`,
    });
  }

  return {
    mode: "validate" as const,
    directory,
    diagnostic: { modelCalls: 0 as const },
    fixtures: inspected,
  };
});

interface ScoreSlackRunFileOptions {
  readonly runPath: string;
  readonly directory: string;
}

export const scoreSlackRunFile = Effect.fn("evals.slack.score")(function* ({
  runPath,
  directory,
}: ScoreSlackRunFileOptions) {
  const artifact = yield* readJsonFixture(runPath, SlackProposalRunArtifactSchema);
  const fixtures = yield* readSlackEvalFixtures(directory);

  return { mode: "score" as const, runPath, ...scoreSlackRun({ artifact, fixtures }) };
});
