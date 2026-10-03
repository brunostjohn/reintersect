import type {
  NamedSlackTitleFixture,
  SlackTitleCheck,
  SlackTitleRunArtifact,
  SlackTitleRunResult,
} from "#evals/slack/types";
import type { TitleViolation } from "#slackImport/types";
import { FileSystem, Path } from "@effect/platform";
import { Array, Effect, Either, Equivalence, HashMap, Option, Order, pipe } from "effect";
import { EvalCorpusError, readJsonFixture } from "#evals/corpus";
import { percentile } from "#evals/memory/runs/latency";
import { SlackTitleFixtureSchema, SlackTitleRunArtifactSchema } from "#evals/slack/types";
import { PROMOTED_TITLE_MAX_LENGTH } from "#slackImport/constants";
import { boundVoiceSample } from "#slackImport/titleVoice";
import { titleViolations, writesLowercase } from "#slackImport/titleVoiceCheck";

const MEDIAN_RANK = 0.5;

const P95_RANK = 0.95;

export const readSlackTitleFixtures = Effect.fn("evals.slack.titles.readFixtures")(function* (
  directory: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const names = pipe(
    yield* fileSystem.readDirectory(directory),
    Array.filter((name) => name.endsWith(".json")),
    Array.sort(Order.string),
  );

  if (!Array.isNonEmptyReadonlyArray(names)) {
    return yield* new EvalCorpusError({ message: `No Slack title fixtures found in ${directory}` });
  }

  return yield* Effect.forEach(names, (fileName) =>
    readJsonFixture(path.join(directory, fileName), SlackTitleFixtureSchema).pipe(
      Effect.mapError((cause) => new EvalCorpusError({ message: `${fileName}: ${String(cause)}` })),
      Effect.map(
        (fixture): NamedSlackTitleFixture => ({ name: path.basename(fileName, ".json"), fixture }),
      ),
    ),
  );
});

const inspectTitleFixture = ({ name, fixture }: NamedSlackTitleFixture) => {
  const { input, referenceTitle } = fixture;

  return {
    fixture: name,
    replies: input.replies.length,
    sampleMessages: input.voiceSample.length,
    sampleChars: Array.reduce(input.voiceSample, 0, (total, text) => total + text.length),
    sampleBounded: Array.getEquivalence(Equivalence.string)(
      boundVoiceSample(input.voiceSample),
      input.voiceSample,
    ),
    authorLowercase: writesLowercase([input.firstMessage, ...input.voiceSample]),
    referenceLength: referenceTitle.length,
    referenceViolations: titleViolations(referenceTitle, input),
  };
};

export const validateSlackTitleCorpus = Effect.fn("evals.slack.titles.validate")(function* (
  directory: string,
) {
  const fixtures = yield* readSlackTitleFixtures(directory);

  const inspected = Array.map(fixtures, inspectTitleFixture);
  const broken = Array.filter(
    inspected,
    ({ sampleBounded, referenceLength, referenceViolations }) =>
      !sampleBounded ||
      referenceLength > PROMOTED_TITLE_MAX_LENGTH ||
      Array.isNonEmptyReadonlyArray(referenceViolations),
  );

  if (Array.isNonEmptyReadonlyArray(broken)) {
    return yield* new EvalCorpusError({
      message: `Unbounded voice sample or rejected reference title in ${Array.join(
        Array.map(broken, ({ fixture }) => fixture),
        ", ",
      )}`,
    });
  }

  return {
    mode: "titles-validate" as const,
    directory,
    diagnostic: { modelCalls: 0 as const },
    fixtures: inspected,
  };
});

const CASING_VIOLATIONS: ReadonlyArray<TitleViolation> = ["casing", "titleCase"];

const titleChecks = (
  result: SlackTitleRunResult,
  named: NamedSlackTitleFixture,
): Readonly<Record<SlackTitleCheck, boolean>> => {
  const violations = titleViolations(result.candidate, named.fixture.input);

  return {
    withinLength: result.candidate.length <= PROMOTED_TITLE_MAX_LENGTH,
    noTrailingPeriod: !Array.contains(violations, "trailingPeriod"),
    noQuotes: !Array.contains(violations, "quotes"),
    casingMatches: !Array.some(CASING_VIOLATIONS, (violation) =>
      Array.contains(violations, violation),
    ),
    passesPostCheck: Array.isEmptyReadonlyArray(violations),
  };
};

interface ScoreSlackTitleRunOptions {
  readonly artifact: SlackTitleRunArtifact;
  readonly fixtures: ReadonlyArray<NamedSlackTitleFixture>;
}

export const scoreSlackTitleRun = ({ artifact, fixtures }: ScoreSlackTitleRunOptions) => {
  const byName = HashMap.fromIterable(Array.map(fixtures, (named) => [named.name, named] as const));
  const [unmatchedFixtures, scores] = Array.partitionMap(artifact.results, (result) =>
    Option.match(HashMap.get(byName, result.fixture), {
      onNone: () => Either.left(result.fixture),
      onSome: (named) => {
        const checks = titleChecks(result, named);
        const values = Object.values(checks);

        return Either.right({
          fixture: result.fixture,
          run: result.run,
          candidate: result.candidate,
          reference: named.fixture.referenceTitle,
          checks,
          passed: Array.filter(values, Boolean).length,
          total: values.length,
        });
      },
    }),
  );

  const durations = Array.map(artifact.results, (result) => result.durationMs);

  return {
    latencyMs: {
      p50: percentile(durations, MEDIAN_RANK),
      p95: percentile(durations, P95_RANK),
    },
    integrity: {
      expected: fixtures.length * artifact.runs,
      completed: artifact.results.length,
      failed: artifact.failures.length,
      accepted: Array.filter(artifact.results, ({ accepted }) => accepted).length,
      retried: Array.filter(artifact.results, ({ attempts }) => attempts > 1).length,
      unmatchedFixtures,
    },
    scores,
  };
};

interface ScoreSlackTitleRunFileOptions {
  readonly runPath: string;
  readonly directory: string;
}

export const scoreSlackTitleRunFile = Effect.fn("evals.slack.titles.score")(function* ({
  runPath,
  directory,
}: ScoreSlackTitleRunFileOptions) {
  const artifact = yield* readJsonFixture(runPath, SlackTitleRunArtifactSchema);
  const fixtures = yield* readSlackTitleFixtures(directory);

  return { mode: "titles-score" as const, runPath, ...scoreSlackTitleRun({ artifact, fixtures }) };
});
