import type { ChatScript } from "@reintersect/chat-structuring/script";
import type {
  PassResult,
  PlacementRequest,
  Placer,
  SimulationConfig,
  SimulationPass,
} from "@reintersect/chat-structuring/simulate";
import type { ReasoningEffort } from "#ai";
import type { TaskRoute } from "#circleChat/route/types";
import type { AssignPipeline } from "#evals/structuring/types";
import {
  CASCADE_SIMULATION,
  FRONTIER_PRODUCTION_SIMULATION,
  FRONTIER_SIMULATION,
} from "@reintersect/chat-structuring/simulate";
import { Array, Config, Effect, Option } from "effect";
import { TIER_TWO_SOURCE } from "#circleChat/place/cascade";
import { assignPromptVersion } from "#circleChat/prompts/assign";
import {
  assignPromiseActs,
  assignRecheckReasoning,
  loadTierTwoRoute,
} from "#circleChat/route/config";
import { evalTaskRoute, loadEvalTaskRoute } from "#evals/structuring/routes";

export const FRONTIER_WINDOWS = ["production", "wide"] as const;

export type FrontierWindow = (typeof FRONTIER_WINDOWS)[number];

const FRONTIER_WINDOW_SIMULATIONS: Readonly<Record<FrontierWindow, SimulationConfig>> = {
  production: FRONTIER_PRODUCTION_SIMULATION,
  wide: FRONTIER_SIMULATION,
};

const FRONTIER_WINDOW_LABELS: Readonly<Record<FrontierWindow, string>> = {
  production: "production place window (quiet 0.6 s, max 2 s, 8 messages)",
  wide: "wide quiet window (quiet 2 s, max 6 s)",
};

const frontierWindow = Config.literal(...FRONTIER_WINDOWS)("STRUCTURING_EVAL_FRONTIER_WINDOW").pipe(
  Config.withDefault<FrontierWindow>("production"),
  Effect.orDie,
);

export interface AssignRoutes {
  readonly frontier: TaskRoute;
  readonly recheckReasoning: ReasoningEffort;
  readonly tierTwo: TaskRoute;
  readonly promiseActs: boolean;
  readonly window: FrontierWindow;
}

export const loadAssignRoutes = Effect.all({
  frontier: loadEvalTaskRoute("assign"),
  recheckReasoning: assignRecheckReasoning,
  tierTwo: Effect.map(loadTierTwoRoute, evalTaskRoute),
  promiseActs: assignPromiseActs,
  window: frontierWindow,
});

export interface ModelPass {
  readonly label: string;
  readonly route: TaskRoute;
  readonly reasoning: ReasoningEffort;
  readonly promiseActs: boolean;
  readonly relabel: (result: PassResult) => PassResult;
}

export type RulesPlacer = Placer<never, never>;

export interface PaidPipeline {
  readonly name: AssignPipeline;
  readonly config: SimulationConfig;
  readonly modelPass: (pass: SimulationPass) => Option.Option<ModelPass>;
  readonly withoutModel: RulesPlacer;
  readonly identity: Readonly<Record<string, unknown>>;
}

export interface AssignPipelineSpec<E, R> {
  readonly name: AssignPipeline;
  readonly config: SimulationConfig;
  readonly concurrency: number;
  readonly paid: boolean;
  readonly placerFor: (script: ChatScript) => Placer<E, R>;
  readonly identity: Readonly<Record<string, unknown>>;
}

const NOTHING: PassResult = { placements: [], escalated: [] };

const asTierTwo = (result: PassResult): PassResult => ({
  ...result,
  placements: Array.map(result.placements, (placement) => ({
    ...placement,
    source: TIER_TWO_SOURCE,
  })),
});

const routeIdentity = ({ primary }: TaskRoute) => ({
  provider: primary.provider,
  model: primary.model,
  reasoning: primary.reasoning,
});

export const frontierPipeline = (routes: AssignRoutes): PaidPipeline => ({
  name: "frontier",
  config: FRONTIER_WINDOW_SIMULATIONS[routes.window],
  modelPass: (pass) =>
    Option.liftPredicate(
      {
        label: `frontier ${pass}`,
        route: routes.frontier,
        reasoning: pass === "recheck" ? routes.recheckReasoning : routes.frontier.primary.reasoning,
        promiseActs: routes.promiseActs,
        relabel: (result: PassResult) => result,
      },
      () => pass !== "batch",
    ),
  withoutModel: () => Effect.succeed(NOTHING),
  identity: {
    pipeline: "frontier",
    route: routeIdentity(routes.frontier),
    recheckReasoning: routes.recheckReasoning,
    promptVersion: assignPromptVersion(routes.promiseActs),
    promiseActs: routes.promiseActs,
    simulation: FRONTIER_WINDOW_LABELS[routes.window],
    batch: "nothing applied, as in production",
  },
});

export const tierTwoPipeline = (routes: AssignRoutes, tiers: RulesPlacer): PaidPipeline => ({
  name: "cascade",
  config: CASCADE_SIMULATION,
  modelPass: (pass) =>
    Option.liftPredicate(
      {
        label: "tier 2 batch",
        route: routes.tierTwo,
        reasoning: routes.tierTwo.primary.reasoning,
        promiseActs: false,
        relabel: asTierTwo,
      },
      () => pass === "batch",
    ),
  withoutModel: tiers,
  identity: {
    pipeline: "cascade",
    tiers: [0, 1, 2],
    similarity: "tfidf",
    tierTwo: routeIdentity(routes.tierTwo),
    promptVersion: assignPromptVersion(false),
    recheck: "tiers 0 and 1; tier 3 has no model yet",
  },
});

export const offlineCascadeSpec = (tiers: RulesPlacer): AssignPipelineSpec<never, never> => ({
  name: "cascade",
  config: CASCADE_SIMULATION,
  concurrency: 1,
  paid: false,
  placerFor: () => tiers,
  identity: { pipeline: "cascade", offline: true, tiers: [0, 1], similarity: "tfidf" },
});

export const unplaced = (request: PlacementRequest): PassResult => ({
  placements: [],
  escalated: Array.map(request.targets, ({ id }) => id),
});
