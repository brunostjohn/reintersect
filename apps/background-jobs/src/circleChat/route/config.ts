import type { StructuringTask } from "@reintersect/chat-structuring/contract";
import type { ReasoningEffort } from "#ai";
import type { ProviderRoute, ServiceTier, StructuringProvider, TaskRoute } from "./types.ts";
import { Config, Effect, Match, Option } from "effect";
import { REASONING_EFFORTS } from "#ai";
import { SERVICE_TIERS, STRUCTURING_PROVIDERS } from "./types.ts";

export const STRUCTURING_FRONTIER_MODEL = "openai/gpt-6.1-sol";

export const STRUCTURING_CARD_MODEL = "openai/gpt-6-luna";

export const STRUCTURING_FRONTIER_FLEX_MODEL = `${STRUCTURING_FRONTIER_MODEL}:floor`;

export const STRUCTURING_CARD_FLEX_MODEL = `${STRUCTURING_CARD_MODEL}:floor`;

export const STRUCTURING_TIER_TWO_MODEL = STRUCTURING_CARD_MODEL;

const TIER_TWO_ENV_PREFIX = "AI_STRUCTURING_TIER2";

const RULES_MODEL = "rules";

const openrouter = (model: string, reasoning: ReasoningEffort): ProviderRoute => ({
  provider: "openrouter",
  model,
  reasoning,
});

const RULES_ROUTE: ProviderRoute = { provider: "rules", model: RULES_MODEL, reasoning: "none" };

export const DEFAULT_TASK_ROUTES: Readonly<Record<StructuringTask, ProviderRoute>> = {
  act: RULES_ROUTE,
  link: RULES_ROUTE,
  assign: openrouter(STRUCTURING_FRONTIER_MODEL, "low"),
  title: openrouter(STRUCTURING_CARD_MODEL, "low"),
  line: openrouter(STRUCTURING_CARD_FLEX_MODEL, "low"),
  status: openrouter(STRUCTURING_CARD_MODEL, "low"),
  settled: openrouter(STRUCTURING_FRONTIER_MODEL, "low"),
  status_proposal: openrouter(STRUCTURING_FRONTIER_FLEX_MODEL, "medium"),
  reopens: openrouter(STRUCTURING_FRONTIER_MODEL, "low"),
  same_topic: openrouter(STRUCTURING_FRONTIER_MODEL, "low"),
  answerable: openrouter(STRUCTURING_FRONTIER_MODEL, "low"),
  consolidate: openrouter(STRUCTURING_FRONTIER_FLEX_MODEL, "medium"),
  promise: openrouter(STRUCTURING_CARD_MODEL, "low"),
  promise_check: openrouter(STRUCTURING_FRONTIER_MODEL, "medium"),
};

export const assignRecheckReasoning = Config.literal(...REASONING_EFFORTS)(
  "AI_STRUCTURING_ASSIGN_RECHECK_REASONING",
).pipe(Config.withDefault("medium"), Effect.orDie);

export const assignPromiseActs = Config.boolean("AI_STRUCTURING_ASSIGN_PROMISE_ACTS").pipe(
  Config.withDefault(true),
  Effect.orDie,
);

export const taskEnvKey = (task: StructuringTask, suffix: string) =>
  `AI_STRUCTURING_${task.toUpperCase()}_${suffix}`;

const defaultModel = (task: StructuringTask, provider: StructuringProvider) =>
  Match.value(provider).pipe(
    Match.when("rules", () => RULES_MODEL),
    Match.when("reintersect-ml", () => `reintersect-ml/${task}`),
    Match.when("openrouter", () =>
      DEFAULT_TASK_ROUTES[task].provider === "openrouter"
        ? DEFAULT_TASK_ROUTES[task].model
        : STRUCTURING_FRONTIER_MODEL,
    ),
    Match.exhaustive,
  );

const providerConfig = (name: string) => Config.literal(...STRUCTURING_PROVIDERS)(name);

const reasoningConfig = (name: string) => Config.literal(...REASONING_EFFORTS)(name);

const tierConfig = (name: string) =>
  Config.literal(...SERVICE_TIERS)(name).pipe(Config.withDefault<ServiceTier>("standard"));

const withTier = (route: ProviderRoute, tier: ServiceTier): ProviderRoute =>
  tier === "standard" ? route : { ...route, tier };

export const loadTaskRoute = Effect.fn("circleChat.route.load")(function* (task: StructuringTask) {
  const fallback = DEFAULT_TASK_ROUTES[task];

  const provider = yield* providerConfig(taskEnvKey(task, "PROVIDER")).pipe(
    Config.withDefault(fallback.provider),
  );
  const model = yield* Config.string(taskEnvKey(task, "MODEL")).pipe(
    Config.withDefault(
      provider === fallback.provider ? fallback.model : defaultModel(task, provider),
    ),
  );
  const reasoning = yield* reasoningConfig(taskEnvKey(task, "REASONING")).pipe(
    Config.withDefault(fallback.reasoning),
  );
  const tier = yield* tierConfig(taskEnvKey(task, "TIER"));
  const shadowProvider = yield* Config.option(providerConfig(taskEnvKey(task, "SHADOW_PROVIDER")));
  const shadowModel = yield* Config.option(Config.string(taskEnvKey(task, "SHADOW_MODEL")));

  return {
    task,
    primary: withTier({ provider, model, reasoning }, tier),
    shadow: Option.map(shadowProvider, (shadow) => ({
      provider: shadow,
      model: Option.getOrElse(shadowModel, () => defaultModel(task, shadow)),
      reasoning,
    })),
    fallback,
  } satisfies TaskRoute;
}, Effect.orDie);

export const loadTierTwoRoute = Effect.gen(function* () {
  const provider = yield* providerConfig(`${TIER_TWO_ENV_PREFIX}_PROVIDER`).pipe(
    Config.withDefault("openrouter"),
  );
  const model = yield* Config.string(`${TIER_TWO_ENV_PREFIX}_MODEL`).pipe(
    Config.withDefault(
      provider === "openrouter" ? STRUCTURING_TIER_TWO_MODEL : defaultModel("assign", provider),
    ),
  );
  const reasoning = yield* reasoningConfig(`${TIER_TWO_ENV_PREFIX}_REASONING`).pipe(
    Config.withDefault("low"),
  );
  const route: ProviderRoute = { provider, model, reasoning };

  return {
    task: "assign",
    primary: route,
    shadow: Option.none(),
    fallback: route,
  } satisfies TaskRoute;
}).pipe(Effect.orDie);
