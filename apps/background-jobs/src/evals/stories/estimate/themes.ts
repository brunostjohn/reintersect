import type { StoriesCorpus } from "#evals/stories/corpus/types";
import type { JudgeCallRecord } from "#evals/stories/themes/types";
import type { PlannedStoryCalls, StoryEstimateRoute, SuitePlanContext } from "#evals/stories/types";
import { Array, Effect, HashMap, Number, Option, String } from "effect";
import { corpusStoryUnits } from "#evals/stories/corpus/units";
import { oracleThemeJudgeStage } from "#evals/stories/themes/oracle";
import { runThemeReplay } from "#evals/stories/themes/replay";
import { STORY_EMBEDDING_DEFAULT_MODEL } from "#stories/config";
import { STORY_EMBEDDING_CHUNK } from "#stories/themes/embed";
import { StoryUnitEligibility } from "#stories/units/types";

export const CHARS_PER_TOKEN = 4;

export const REASONING_TOKENS = { none: 0, low: 512, medium: 2048, high: 6144 } as const;

export const THEME_OUTPUT_TOKENS_PER_CLUSTER = 160;

export const THEME_REPAIR_ALLOWANCE = 0.3;

export const SAME_RUN_CHECK_OUTPUT_TOKENS = 120;

export const tokensOf = (text: string) => Math.ceil(text.length / CHARS_PER_TOKEN);

const oracleReplayCalls = (corpus: StoriesCorpus) =>
  Effect.map(
    runThemeReplay({
      corpus,
      units: corpusStoryUnits(corpus),
      embeddings: HashMap.empty(),
      stage: oracleThemeJudgeStage(corpus),
    }),
    ({ calls, checks }) => ({ calls, checks }),
  );

const promptTokens = (records: ReadonlyArray<JudgeCallRecord>) =>
  Number.sumAll(Array.map(records, ({ promptChars }) => Math.ceil(promptChars / CHARS_PER_TOKEN)));

interface SameRunCheckRowOptions {
  readonly checks: ReadonlyArray<JudgeCallRecord>;
  readonly runs: number;
  readonly model: string;
  readonly route: StoryEstimateRoute;
}

const sameRunCheckRows = ({ checks, runs, model, route }: SameRunCheckRowOptions) =>
  Array.match(checks, {
    onEmpty: () => [],
    onNonEmpty: (planned): ReadonlyArray<PlannedStoryCalls> => [
      {
        label: "same-run check (oracle replay shape, no embeddings)",
        model,
        reasoning: "low",
        route,
        kind: "run",
        calls: planned.length * runs,
        inputTokens: promptTokens(planned) * runs,
        outputTokens: planned.length * (SAME_RUN_CHECK_OUTPUT_TOKENS + REASONING_TOKENS.low) * runs,
      },
    ],
  });

const embeddingRow = (corpora: ReadonlyArray<StoriesCorpus>): PlannedStoryCalls => {
  const perCorpus = Array.map(corpora, (corpus) =>
    Array.filterMap(corpusStoryUnits(corpus), ({ draft, text }) =>
      Option.liftPredicate(
        text,
        () =>
          StoryUnitEligibility.$is("Eligible")(draft.eligibility) && String.isNonEmpty(text.trim()),
      ),
    ),
  );

  return {
    label: "unit embeddings (cached per corpus and seed; OpenRouter even on a subscription run)",
    model: STORY_EMBEDDING_DEFAULT_MODEL,
    reasoning: "none",
    route: "openrouter",
    kind: "run",
    calls: Number.sumAll(
      Array.map(perCorpus, (texts) => Math.ceil(texts.length / STORY_EMBEDDING_CHUNK)),
    ),
    inputTokens: Number.sumAll(Array.flatMap(perCorpus, (texts) => Array.map(texts, tokensOf))),
    outputTokens: 0,
  };
};

export const planThemes = ({ corpora, runs, models }: SuitePlanContext) =>
  Effect.map(Effect.forEach(corpora, oracleReplayCalls), (perCorpus) => {
    const calls = Array.flatMap(perCorpus, (replayed) => replayed.calls);
    const checks = Array.flatMap(perCorpus, (replayed) => replayed.checks);
    const inputTokens = promptTokens(calls);
    const outputTokens = Number.sumAll(
      Array.map(
        calls,
        ({ clusters }) => clusters * THEME_OUTPUT_TOKENS_PER_CLUSTER + REASONING_TOKENS.low,
      ),
    );

    return [
      ...Array.flatMap(
        models.candidates,
        (model): ReadonlyArray<PlannedStoryCalls> => [
          {
            label: "theme judge (oracle replay shape, no embeddings)",
            model,
            reasoning: "low",
            route: models.route,
            kind: "run",
            calls: calls.length * runs,
            inputTokens: inputTokens * runs,
            outputTokens: outputTokens * runs,
          },
          {
            label: "theme judge repair allowance",
            model,
            reasoning: "low",
            route: models.route,
            kind: "run",
            calls: Math.ceil(calls.length * runs * THEME_REPAIR_ALLOWANCE),
            inputTokens: Math.ceil(inputTokens * runs * THEME_REPAIR_ALLOWANCE),
            outputTokens: Math.ceil(outputTokens * runs * THEME_REPAIR_ALLOWANCE),
          },
          ...sameRunCheckRows({ checks, runs, model, route: models.route }),
        ],
      ),
      embeddingRow(corpora),
    ];
  });
