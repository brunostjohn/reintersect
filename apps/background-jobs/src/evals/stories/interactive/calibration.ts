import type { StoriesCalibrateOptions } from "#evals/stories/commands/suiteArgs";
import type { AdherenceExample } from "#evals/stories/interactive/adherenceExamples";
import type { AdherenceVerdict } from "#evals/stories/interactive/types";
import type { PlannedStoryCalls, StoryEstimateRoute } from "#evals/stories/types";
import { Array, Clock, Console, Effect, Option, pipe, Record } from "effect";
import { estimateRouteOf } from "#evals/stories/estimate/models";
import { REASONING_TOKENS, tokensOf } from "#evals/stories/estimate/themes";
import {
  ADHERENCE_PROMPT_VERSION,
  ADHERENCE_REASONING,
  adherencePrompt,
  judgeAdherence,
} from "#evals/stories/interactive/adherence";
import {
  ADHERENCE_CALIBRATION,
  ADHERENCE_CALIBRATION_VERSION,
} from "#evals/stories/interactive/adherenceExamples";
import { storyJudgeIdentity } from "#evals/stories/routes/index";
import { writeStoryArtifact } from "#evals/stories/runs/artifacts";
import { gatePlannedStoryRun } from "#evals/stories/runs/paid";
import { StoriesGateFailedError } from "#evals/stories/runs/types";

export const ADHERENCE_CALIBRATION_MIN_AGREEMENT = 0.85;

const CALIBRATION_OUTPUT_TOKENS = 80;

export interface AdherenceCalibrationResult {
  readonly example: AdherenceExample;
  readonly verdict: Option.Option<AdherenceVerdict>;
}

export const scoreAdherenceCalibration = (results: ReadonlyArray<AdherenceCalibrationResult>) => {
  const total = results.length;
  const agreed = Array.filter(results, ({ example, verdict }) =>
    Option.contains(verdict, example.expected),
  );
  const polarity = Array.filter(results, ({ example, verdict }) =>
    Option.exists(verdict, (got) => (got === "followed") === (example.expected === "followed")),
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
      label: "adherence calibration",
      model: judgeModel,
      reasoning: ADHERENCE_REASONING,
      route,
      kind: "run",
      calls: ADHERENCE_CALIBRATION.length,
      inputTokens: Array.reduce(ADHERENCE_CALIBRATION, 0, (total, example) => {
        const prompt = adherencePrompt(example);

        return total + tokensOf(prompt.instructions) + tokensOf(prompt.user);
      }),
      outputTokens:
        ADHERENCE_CALIBRATION.length *
        (CALIBRATION_OUTPUT_TOKENS + REASONING_TOKENS[ADHERENCE_REASONING]),
    },
  ] satisfies ReadonlyArray<PlannedStoryCalls>;

export const calibrateAdherence = Effect.fn("evals.stories.interactive.calibrate")(function* ({
  route,
  concurrency,
  catalogPath,
}: StoriesCalibrateOptions) {
  const { promptVersion, ...judge } = yield* storyJudgeIdentity(ADHERENCE_PROMPT_VERSION);

  yield* gatePlannedStoryRun({
    suite: "interactive",
    title: "stories interactive calibrate",
    planned: calibrationRows(estimateRouteOf(route), judge.model),
    route,
    concurrency,
    catalogPath,
  });

  const startedAt = yield* Clock.currentTimeMillis;

  const results = yield* Effect.forEach(
    ADHERENCE_CALIBRATION,
    (example) =>
      Effect.map(
        judgeAdherence(example),
        ({ verdict }): AdherenceCalibrationResult => ({ example, verdict }),
      ),
    { concurrency },
  );
  const report = scoreAdherenceCalibration(results);
  const artifactPath = yield* writeStoryArtifact({
    suite: "interactive",
    name: `calibration-${startedAt}`,
    artifact: {
      kind: "stories-adherence-calibration",
      calibrationVersion: ADHERENCE_CALIBRATION_VERSION,
      promptVersion,
      judge,
      ...report,
    },
  });

  yield* Console.log(
    Array.join(
      [
        `stories interactive calibrate: ${judge.provider} ${judge.model} (${judge.reasoning}), ${report.examples} examples`,
        `  agreement ${report.agreement.toFixed(2)}, followed-or-not agreement ${report.polarityAgreement.toFixed(2)}, unjudged ${report.unjudged}`,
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

  if (report.agreement < ADHERENCE_CALIBRATION_MIN_AGREEMENT) {
    return yield* new StoriesGateFailedError({
      artifactPath,
      failures: [
        `agreement ${report.agreement.toFixed(2)} is below ${ADHERENCE_CALIBRATION_MIN_AGREEMENT}`,
      ],
      message: "The adherence judge disagrees with the calibration labels too often to trust",
    });
  }

  return report;
});
