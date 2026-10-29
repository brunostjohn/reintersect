import type {
  ModelPrice,
  PlannedStoryCalls,
  PricedStoryCalls,
  StoryEstimateModels,
  StorySuite,
  SuitePlanner,
} from "#evals/stories/types";
import { Array, Console, Effect, HashMap, Number, Option } from "effect";
import { catalogPrices, loadOpenRouterCatalog } from "#evals/documents/catalog";
import { generateStoriesCorpus, STORIES_CORPUS_VERSION } from "#evals/stories/corpus/generator";
import { planInteractive } from "#evals/stories/estimate/interactive";
import { planLongitudinal } from "#evals/stories/estimate/longitudinal";
import { planLeaks } from "#evals/stories/estimate/requests";
import { planThemes } from "#evals/stories/estimate/themes";
import { storyWallTimeLine } from "#evals/stories/estimate/wallTime";
import { planWrite } from "#evals/stories/estimate/writer";
import { SUBSCRIPTION_CALL_COST_USD } from "#stories/model/cost";

export const STORY_SUITE_PLANS: Readonly<Record<StorySuite, SuitePlanner>> = {
  themes: planThemes,
  write: planWrite,
  longitudinal: planLongitudinal,
  leaks: planLeaks,
  interactive: planInteractive,
};

export const priceStoryCalls = (
  planned: ReadonlyArray<PlannedStoryCalls>,
  prices: HashMap.HashMap<string, ModelPrice>,
) =>
  Array.map(
    planned,
    (row): PricedStoryCalls => ({
      ...row,
      usd:
        row.route === "subscription"
          ? Option.some(SUBSCRIPTION_CALL_COST_USD)
          : Option.map(
              HashMap.get(prices, row.model),
              (price) => row.inputTokens * price.prompt + row.outputTokens * price.completion,
            ),
    }),
  );

const dollars = (value: number) => `$${value.toFixed(value > 0 && value < 0.01 ? 4 : 2)}`;

const rowCost = ({ route, usd }: PricedStoryCalls) =>
  route === "subscription"
    ? "$0 on the subscription"
    : Option.match(usd, { onNone: () => "price unknown", onSome: (value) => dollars(value) });

export const estimateRowLine = (row: PricedStoryCalls) =>
  `  ${row.label}: ${row.calls} calls to ${row.model} (${row.reasoning}), about ${row.inputTokens} input and ${row.outputTokens} output tokens, ${rowCost(row)}`;

export interface RenderEstimateOptions {
  readonly suite: StorySuite;
  readonly seeds: ReadonlyArray<number>;
  readonly runs: number;
  readonly priced: ReadonlyArray<PricedStoryCalls>;
  readonly concurrency: number;
}

export const renderStoryEstimate = ({
  suite,
  seeds,
  runs,
  priced,
  concurrency,
}: RenderEstimateOptions) => {
  const [calibration, run] = Array.partition(priced, ({ kind }) => kind === "run");
  const [subscription, openRouter] = Array.partition(run, ({ route }) => route === "openrouter");
  const known = Array.getSomes(Array.map(openRouter, ({ usd }) => usd));
  const unknown = Array.filter(openRouter, ({ usd }) => Option.isNone(usd));

  return Array.join(
    [
      `stories estimate ${suite}: corpus ${STORIES_CORPUS_VERSION}, seeds ${Array.join(Array.map(seeds, String), ",")}, runs ${runs}; nothing was run`,
      "  input = characters / 4; output = expected answer plus the reasoning allowance",
      ...Array.map(run, estimateRowLine),
      `  OpenRouter total: about ${dollars(Number.sumAll(known))}${Array.isNonEmptyReadonlyArray(unknown) ? `, plus ${unknown.length} rows with no catalogue price` : ""}`,
      ...(Array.isNonEmptyReadonlyArray(subscription)
        ? [
            `  subscription: ${Number.sumAll(Array.map(subscription, ({ calls }) => calls))} calls at $0; they spend this machine's claude or codex quota, not dollars`,
          ]
        : []),
      storyWallTimeLine(run, concurrency),
      ...Array.map(
        calibration,
        (row) => `  once per judge change, not part of a run: ${estimateRowLine(row).trimStart()}`,
      ),
      ...(Array.isNonEmptyReadonlyArray(openRouter)
        ? ["  every paid run needs this estimate and Bruno's go first"]
        : []),
    ],
    "\n",
  );
};

const withoutPrices = (reason: string) =>
  Console.error(
    `OpenRouter price catalogue unavailable (${reason}); estimating without prices`,
  ).pipe(Effect.as(HashMap.empty<string, ModelPrice>()));

export const loadStoryPrices = (catalogPath: Option.Option<string>) =>
  loadOpenRouterCatalog(catalogPath).pipe(
    Effect.map(catalogPrices),
    Effect.catchTags({
      RequestError: (error) => withoutPrices(error.message),
      ResponseError: (error) => withoutPrices(error.message),
      ParseError: (error) => withoutPrices(error.message),
    }),
  );

export const storyPricesFor = (
  planned: ReadonlyArray<PlannedStoryCalls>,
  catalogPath: Option.Option<string>,
) =>
  Effect.if(
    Array.some(planned, ({ route }) => route === "openrouter"),
    {
      onTrue: () => loadStoryPrices(catalogPath),
      onFalse: () => Effect.succeed(HashMap.empty<string, ModelPrice>()),
    },
  );

export interface EstimateStorySuiteOptions {
  readonly suite: StorySuite;
  readonly seeds: Array.NonEmptyReadonlyArray<number>;
  readonly runs: number;
  readonly models: StoryEstimateModels;
  readonly concurrency: number;
  readonly catalogPath: Option.Option<string>;
}

export const estimateStorySuite = Effect.fn("evals.stories.estimate")(function* ({
  suite,
  seeds,
  runs,
  models,
  concurrency,
  catalogPath,
}: EstimateStorySuiteOptions) {
  const corpora = Array.map(seeds, (seed) => generateStoriesCorpus({ seed }));
  const planned = yield* STORY_SUITE_PLANS[suite]({ corpora, runs, models });
  const prices = yield* storyPricesFor(planned, catalogPath);
  const priced = priceStoryCalls(planned, prices);

  yield* Console.log(renderStoryEstimate({ suite, seeds, runs, priced, concurrency }));

  return priced;
});
