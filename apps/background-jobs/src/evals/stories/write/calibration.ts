import type { StoriesCalibrateOptions } from "#evals/stories/commands/suiteArgs";
import type { PlannedStoryCalls, StoryEstimateRoute } from "#evals/stories/types";
import type { CalibrationExample } from "#evals/stories/write/calibrationExamples";
import type { FaithfulnessVerdict } from "#evals/stories/write/faithfulness";
import { Array, Clock, Console, Effect, HashMap, Option, pipe, Record } from "effect";
import { estimateRouteOf } from "#evals/stories/estimate/models";
import { REASONING_TOKENS, tokensOf } from "#evals/stories/estimate/themes";
import { storyJudgeIdentity } from "#evals/stories/routes/index";
import { writeStoryArtifact } from "#evals/stories/runs/artifacts";
import { gatePlannedStoryRun } from "#evals/stories/runs/paid";
import { StoriesGateFailedError } from "#evals/stories/runs/types";
import {
  FAITHFULNESS_CALIBRATION,
  FAITHFULNESS_CALIBRATION_VERSION,
} from "#evals/stories/write/calibrationExamples";
import {
  FAITHFULNESS_PROMPT_VERSION,
  FAITHFULNESS_REASONING,
  faithfulnessPrompt,
  judgeFaithfulness,
} from "#evals/stories/write/faithfulness";

export const FAITHFULNESS_CALIBRATION_MIN_AGREEMENT = 0.85;

const CALIBRATION_OUTPUT_TOKENS = 120;

const SENTENCE_ID = "s1";

const judgedSentence = (example: CalibrationExample) =>
  [{ id: SENTENCE_ID, text: example.sentence, evidence: example.evidence }] as const;

export interface CalibrationResult {
  readonly example: CalibrationExample;
  readonly verdict: Option.Option<FaithfulnessVerdict>;
}

export const scoreCalibration = (results: ReadonlyArray<CalibrationResult>) => {
  const total = results.length;
  const agreed = Array.filter(results, ({ example, verdict }) =>
    Option.contains(verdict, example.expected),
  );
  const polarity = Array.filter(results, ({ example, verdict }) =>
    Option.exists(verdict, (got) => (got === "supported") === (example.expected === "supported")),
  );

  return {
    examples: total,
    agreement: total === 0 ? 0 : agreed.length / total,
    polarityAgreement: total === 0 ? 0 : polarity.length / total,
    unjudged: Array.filter(results, ({ verdict }) => Option.isNone(verdict)).length,
    confusion: pipe(
      Array.groupBy(
        results,
        ({ example, verdict }) => `${example.expected}->${Option.getOrElse(verdict, () => "none")}`,
      ),
      Record.map((group) => group.length),
    ),
    misses: Array.filterMap(results, ({ example, verdict }) =>
      Option.liftPredicate(
        {
          id: example.id,
          expected: example.expected,
          got: Option.getOrNull(verdict),
          trap: example.trap,
        },
        () => !Option.contains(verdict, example.expected),
      ),
    ),
  };
};

const calibrationRows = (route: StoryEstimateRoute, judgeModel: string) =>
  [
    {
      label: "faithfulness calibration",
      model: judgeModel,
      reasoning: FAITHFULNESS_REASONING,
      route,
      kind: "run",
      calls: FAITHFULNESS_CALIBRATION.length,
      inputTokens: Array.reduce(FAITHFULNESS_CALIBRATION, 0, (total, example) => {
        const prompt = faithfulnessPrompt(judgedSentence(example));

        return total + tokensOf(prompt.instructions) + tokensOf(prompt.user);
      }),
      outputTokens:
        FAITHFULNESS_CALIBRATION.length *
        (CALIBRATION_OUTPUT_TOKENS + REASONING_TOKENS[FAITHFULNESS_REASONING]),
    },
  ] satisfies ReadonlyArray<PlannedStoryCalls>;

export const calibrateFaithfulness = Effect.fn("evals.stories.write.calibrate")(function* ({
  route,
  concurrency,
  catalogPath,
}: StoriesCalibrateOptions) {
  const { promptVersion, ...judge } = yield* storyJudgeIdentity(FAITHFULNESS_PROMPT_VERSION);

  yield* gatePlannedStoryRun({
    suite: "write",
    title: "stories write calibrate",
    planned: calibrationRows(estimateRouteOf(route), judge.model),
    route,
    concurrency,
    catalogPath,
  });

  const startedAt = yield* Clock.currentTimeMillis;

  const results = yield* Effect.forEach(
    FAITHFULNESS_CALIBRATION,
    (example) =>
      Effect.map(
        judgeFaithfulness(judgedSentence(example)),
        ({ verdicts }): CalibrationResult => ({
          example,
          verdict: HashMap.get(verdicts, SENTENCE_ID),
        }),
      ),
    { concurrency },
  );
  const report = scoreCalibration(results);
  const artifactPath = yield* writeStoryArtifact({
    suite: "write",
    name: `calibration-${startedAt}`,
    artifact: {
      kind: "stories-faithfulness-calibration",
      calibrationVersion: FAITHFULNESS_CALIBRATION_VERSION,
      promptVersion,
      judge,
      ...report,
    },
  });

  yield* Console.log(
    Array.join(
      [
        `stories write calibrate: ${judge.provider} ${judge.model} (${judge.reasoning}), ${report.examples} examples`,
        `  agreement ${report.agreement.toFixed(2)}, supported-or-not agreement ${report.polarityAgreement.toFixed(2)}, unjudged ${report.unjudged}`,
        ...Array.map(
          report.misses,
          ({ id, expected, got, trap }) =>
            `  miss ${id}: expected ${expected}, got ${got ?? "none"} (${trap})`,
        ),
        `artifact: ${artifactPath}`,
      ],
      "\n",
    ),
  );

  if (report.agreement < FAITHFULNESS_CALIBRATION_MIN_AGREEMENT) {
    return yield* new StoriesGateFailedError({
      artifactPath,
      failures: [
        `agreement ${report.agreement.toFixed(2)} is below ${FAITHFULNESS_CALIBRATION_MIN_AGREEMENT}`,
      ],
      message:
        "The faithfulness judge disagrees with the calibration labels too often to trust its scores",
    });
  }

  return report;
});
