import type { StoryBakeOffStage } from "#evals/stories/runs/stages";
import type {
  PlannedStoryCalls,
  PricedStoryCalls,
  StoryEstimateModels,
  StorySuite,
} from "#evals/stories/types";
import type { StoryTask } from "#stories/model/routes";
import { Array, Console, Effect, HashMap, Number, Option } from "effect";
import {
  estimateStorySuite,
  priceStoryCalls,
  renderStoryEstimate,
  storyPricesFor,
} from "#evals/stories/estimate/index";
import { estimateRouteOf } from "#evals/stories/estimate/models";
import { StoryEvalRoutes, StoryRouteChoice } from "#evals/stories/routes/types";
import { StoriesPaidRunRefusedError } from "#evals/stories/runs/types";
import { storyRouteModel } from "#stories/model/routes";

const UNRESOLVED = "unresolved";

export const routedEstimateModels = Effect.fn("evals.stories.routedEstimateModels")(function* (
  route: StoryRouteChoice,
  candidateTask: Option.Option<StoryTask>,
) {
  const routing = yield* StoryEvalRoutes;

  const taskModel = (task: StoryTask) =>
    Option.match(HashMap.get(routing.tasks, task), {
      onNone: () => UNRESOLVED,
      onSome: ({ primary }) => storyRouteModel(primary),
    });
  const judge = Option.match(routing.judge, {
    onNone: () => UNRESOLVED,
    onSome: storyRouteModel,
  });

  return {
    route: estimateRouteOf(route),
    candidates: [Option.match(candidateTask, { onNone: () => judge, onSome: taskModel })],
    task: taskModel,
    judge,
  } satisfies StoryEstimateModels;
});

interface OpenRouterSpendOptions {
  readonly capUsd: number;
  readonly allowPaid: boolean;
  readonly priced: ReadonlyArray<PricedStoryCalls>;
  readonly command: string;
}

const openRouterSpendGate = ({ capUsd, allowPaid, priced, command }: OpenRouterSpendOptions) => {
  const paid = Array.filter(priced, ({ kind, route }) => kind === "run" && route === "openrouter");
  const unpriced = Array.filter(paid, ({ usd }) => Option.isNone(usd)).length;
  const totalUsd = Number.sumAll(Array.getSomes(Array.map(paid, ({ usd }) => usd)));

  if (!allowPaid) {
    return Effect.fail(
      new StoriesPaidRunRefusedError({
        message: `${command} on OpenRouter makes paid model calls. Check OpenRouter /credits, get Bruno's go on the estimate above, then re-run with --allow-paid.`,
      }),
    );
  }
  if (unpriced > 0) {
    return Effect.fail(
      new StoriesPaidRunRefusedError({
        message: `${command}: ${unpriced} estimate rows have no catalogue price, so --cap=${capUsd} can't be checked. Pass --catalog=<file> with their prices.`,
      }),
    );
  }
  if (totalUsd > capUsd) {
    return Effect.fail(
      new StoriesPaidRunRefusedError({
        message: `${command}: the estimate of $${totalUsd.toFixed(2)} is above --cap=${capUsd}. Raise the cap only with Bruno's go.`,
      }),
    );
  }

  return Effect.void;
};

export interface EnforceStoryRouteSpendOptions {
  readonly route: StoryRouteChoice;
  readonly priced: ReadonlyArray<PricedStoryCalls>;
  readonly command: string;
}

export const enforceStoryRouteSpend = ({ route, priced, command }: EnforceStoryRouteSpendOptions) =>
  StoryRouteChoice.$match(route, {
    Subscription: () => Effect.void,
    OpenRouter: ({ capUsd, allowPaid }) =>
      openRouterSpendGate({ capUsd, allowPaid, priced, command }),
  });

export interface GateStoryRunOptions {
  readonly stage: StoryBakeOffStage;
  readonly seeds: Array.NonEmptyReadonlyArray<number>;
  readonly runs: number;
  readonly route: StoryRouteChoice;
  readonly concurrency: number;
  readonly catalogPath: Option.Option<string>;
}

export const gateStoryRun = Effect.fn("evals.stories.gateRun")(function* ({
  stage,
  route,
  ...options
}: GateStoryRunOptions) {
  const models = yield* routedEstimateModels(route, Option.some(Array.headNonEmpty(stage.tasks)));
  const priced = yield* estimateStorySuite({ ...options, suite: stage.suite, models });

  yield* Console.log(
    `  this run calls ${Array.headNonEmpty(models.candidates)} for the ${stage.stage} stage; the other rows above use the routes printed before it`,
  );

  return yield* enforceStoryRouteSpend({ route, priced, command: `stories ${stage.suite}` });
});

export interface GatePlannedStoryRunOptions {
  readonly suite: StorySuite;
  readonly title: string;
  readonly planned: ReadonlyArray<PlannedStoryCalls>;
  readonly route: StoryRouteChoice;
  readonly concurrency: number;
  readonly catalogPath: Option.Option<string>;
}

export const gatePlannedStoryRun = Effect.fn("evals.stories.gatePlannedRun")(function* ({
  suite,
  title,
  planned,
  route,
  concurrency,
  catalogPath,
}: GatePlannedStoryRunOptions) {
  const prices = yield* storyPricesFor(planned, catalogPath);
  const priced = priceStoryCalls(planned, prices);

  yield* Console.log(
    Array.join(
      [title, renderStoryEstimate({ suite, seeds: [], runs: 1, priced, concurrency })],
      "\n",
    ),
  );

  return yield* enforceStoryRouteSpend({ route, priced, command: title });
});
