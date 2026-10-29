import type { GoldTheme, GoldUnit, StoriesCorpus } from "#evals/stories/corpus/types";
import type {
  PlannedStoryCalls,
  StoryEstimateRoute,
  StoryReasoning,
  SuitePlanContext,
} from "#evals/stories/types";
import { StoryAudience } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, Number, Option } from "effect";
import { corpusStoryUnits } from "#evals/stories/corpus/units";
import { CHARS_PER_TOKEN, REASONING_TOKENS, tokensOf } from "#evals/stories/estimate/themes";
import { FAITHFULNESS_CALIBRATION } from "#evals/stories/write/calibrationExamples";
import { faithfulnessPrompt } from "#evals/stories/write/faithfulness";
import { writerFixtures, writerPromptChars } from "#evals/stories/write/fixtures";
import { gateOverlapFixtures } from "#evals/stories/write/gateOverlapFixtures";
import { richnessPrompt } from "#evals/stories/write/richness";
import { statusFixtures } from "#evals/stories/write/statusFixtures";

export const WRITER_INSTRUCTION_TOKENS = 4000;

export const WRITER_PROJECTION_TOKENS = 700;

export const WRITER_OUTPUT_TOKENS = 900;

export const WRITER_REPAIR_FACTOR = 1.3;

export const JUDGE_OUTPUT_TOKENS = 300;

export const DISTILL_OUTPUT_TOKENS = 600;

export interface PassContext {
  readonly corpus: StoriesCorpus;
  readonly texts: HashMap.HashMap<string, string>;
}

export const contextOf = (corpus: StoriesCorpus) => ({
  corpus,
  texts: HashMap.fromIterable(
    Array.map(corpusStoryUnits(corpus), ({ draft, text }) => [draft.sourceKey, text] as const),
  ),
});

export const themeUnits = ({ corpus }: PassContext, theme: GoldTheme) =>
  Array.filter(corpus.units, ({ themeId }) => Option.contains(themeId, theme.id));

const evidenceTokens = ({ texts }: PassContext, units: ReadonlyArray<GoldUnit>) =>
  Number.sumAll(
    Array.map(units, ({ unitKey }) =>
      tokensOf(Option.getOrElse(HashMap.get(texts, unitKey), () => "")),
    ),
  );

export interface PassesOverOptions {
  readonly context: PassContext;
  readonly theme: GoldTheme;
  readonly units: ReadonlyArray<GoldUnit>;
}

export const passesOver = ({ context, theme, units }: PassesOverOptions) => {
  const audienceGate = StoryAudience.$match(theme.audience, {
    Workspace: () => Option.none<string>(),
    Gated: ({ gate }) => Option.some<string>(gate),
  });
  const gated = Array.dedupe(
    Array.filter(
      Array.map(units, ({ gateKey }) => gateKey),
      (gateKey) => gateKey !== "story" && !Option.contains(audienceGate, gateKey),
    ),
  );

  return Array.isNonEmptyReadonlyArray(units)
    ? Array.makeBy(1 + gated.length, () => ({ evidenceTokens: evidenceTokens(context, units) }))
    : [];
};

interface RowOptions {
  readonly label: string;
  readonly model: string;
  readonly reasoning: StoryReasoning;
  readonly route: StoryEstimateRoute;
  readonly calls: number;
  readonly inputPerCall: number;
  readonly outputPerCall: number;
}

export const row = ({
  label,
  model,
  reasoning,
  route,
  calls,
  inputPerCall,
  outputPerCall,
}: RowOptions) =>
  ({
    label,
    model,
    reasoning,
    route,
    kind: "run",
    calls: Math.ceil(calls),
    inputTokens: Math.ceil(calls * inputPerCall),
    outputTokens: Math.ceil(calls * (outputPerCall + REASONING_TOKENS[reasoning])),
  }) satisfies PlannedStoryCalls;

export const calibrationRow = (options: RowOptions) =>
  ({ ...row(options), kind: "calibration" }) satisfies PlannedStoryCalls;

export const JUDGE_EVIDENCE_TOKENS = 1000;

export const planWrite = ({ corpora, runs, models }: SuitePlanContext) =>
  Effect.sync(() => {
    const fixtures = [
      ...Array.flatMap(corpora, writerFixtures),
      ...statusFixtures(),
      ...gateOverlapFixtures(),
    ];
    const promptTokens = Array.map(fixtures, (fixture) =>
      Math.ceil(writerPromptChars(fixture) / CHARS_PER_TOKEN),
    );
    const meanPrompt = Number.sumAll(promptTokens) / Math.max(1, promptTokens.length);
    const judgeInstructions = tokensOf(faithfulnessPrompt([]).instructions);
    const richnessInstructions = tokensOf(
      richnessPrompt({ written: [], quotable: [] }).instructions,
    );
    const calls = fixtures.length * runs;

    return [
      ...Array.flatMap(models.candidates, (model) => [
        row({
          label: "writer pass (real prompt per fixture)",
          model,
          reasoning: "medium",
          route: models.route,
          calls: calls * WRITER_REPAIR_FACTOR,
          inputPerCall: meanPrompt,
          outputPerCall: WRITER_OUTPUT_TOKENS,
        }),
        row({
          label: `faithfulness judge for the ${model} run`,
          model: models.judge,
          reasoning: "low",
          route: models.route,
          calls,
          inputPerCall: judgeInstructions + WRITER_OUTPUT_TOKENS + JUDGE_EVIDENCE_TOKENS,
          outputPerCall: JUDGE_OUTPUT_TOKENS,
        }),
        row({
          label: `richness judge for the ${model} run`,
          model: models.judge,
          reasoning: "low",
          route: models.route,
          calls,
          inputPerCall: richnessInstructions + WRITER_OUTPUT_TOKENS + JUDGE_EVIDENCE_TOKENS,
          outputPerCall: JUDGE_OUTPUT_TOKENS,
        }),
      ]),
      calibrationRow({
        label: "faithfulness calibration (stories write calibrate)",
        model: models.judge,
        reasoning: "low",
        route: models.route,
        calls: FAITHFULNESS_CALIBRATION.length,
        inputPerCall:
          judgeInstructions +
          Number.sumAll(
            Array.map(FAITHFULNESS_CALIBRATION, ({ sentence, evidence }) =>
              tokensOf(
                `${sentence}${Array.join(
                  Array.map(evidence, ({ excerpt }) => excerpt),
                  " ",
                )}`,
              ),
            ),
          ) /
            FAITHFULNESS_CALIBRATION.length,
        outputPerCall: JUDGE_OUTPUT_TOKENS,
      }),
    ];
  });
