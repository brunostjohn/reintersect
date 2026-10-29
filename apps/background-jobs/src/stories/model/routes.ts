import type { OpenRouterReasoningEffort } from "@reintersect/effect/ai";
import type { SubscriptionModelRoute } from "#ai/subscription/types";
import { Config, Context, Effect, Option } from "effect";

export const STORY_TASKS = [
  "theme",
  "assign",
  "write",
  "segment",
  "steer",
  "distill",
  "brief",
  "label",
] as const;

export type StoryTask = (typeof STORY_TASKS)[number];

export const STORY_REASONING_EFFORTS = [
  "low",
  "medium",
  "high",
] as const satisfies ReadonlyArray<OpenRouterReasoningEffort>;

export const STORY_FRONTIER_MODEL = "openai/gpt-6.1-sol";

export const STORY_LIGHT_MODEL = "openai/gpt-6-luna";

export interface StoryOpenRouterRoute {
  readonly kind: "openrouter";
  readonly model: string;
  readonly reasoning: OpenRouterReasoningEffort;
}

export type StoryModelRoute = StoryOpenRouterRoute | SubscriptionModelRoute;

export interface StoryTaskRoute {
  readonly primary: StoryModelRoute;
  readonly fallback: Option.Option<StoryModelRoute>;
}

export interface StoryOpenRouterTaskRoute {
  readonly primary: StoryOpenRouterRoute;
  readonly fallback: Option.Option<StoryOpenRouterRoute>;
}

export const STORY_CROSS_PROVIDER_MODEL = "anthropic/claude-sonnet-5";

export const openRouterStoryRoute = (
  model: string,
  reasoning: OpenRouterReasoningEffort,
): StoryOpenRouterRoute => ({ kind: "openrouter", model, reasoning });

const CROSS_PROVIDER_FALLBACK = openRouterStoryRoute(STORY_CROSS_PROVIDER_MODEL, "medium");

const LIGHT_FALLBACK = openRouterStoryRoute(STORY_FRONTIER_MODEL, "low");

const frontier = (reasoning: OpenRouterReasoningEffort): StoryOpenRouterTaskRoute => ({
  primary: openRouterStoryRoute(STORY_FRONTIER_MODEL, reasoning),
  fallback: Option.some(CROSS_PROVIDER_FALLBACK),
});

export const DEFAULT_STORY_ROUTES: Readonly<Record<StoryTask, StoryOpenRouterTaskRoute>> = {
  theme: frontier("low"),
  assign: {
    primary: openRouterStoryRoute(STORY_LIGHT_MODEL, "low"),
    fallback: Option.some(LIGHT_FALLBACK),
  },
  write: frontier("medium"),
  segment: frontier("medium"),
  steer: frontier("medium"),
  distill: frontier("medium"),
  brief: frontier("medium"),
  label: frontier("high"),
};

export const storyTaskEnvKey = (task: StoryTask, suffix: "MODEL" | "REASONING") =>
  `AI_STORIES_${task.toUpperCase()}_${suffix}`;

export const loadOpenRouterTaskRoute = Effect.fn("stories.model.loadOpenRouterRoute")(function* (
  task: StoryTask,
) {
  const defaults = DEFAULT_STORY_ROUTES[task];

  const model = yield* Config.string(storyTaskEnvKey(task, "MODEL")).pipe(
    Config.withDefault(defaults.primary.model),
  );
  const reasoning = yield* Config.literal(...STORY_REASONING_EFFORTS)(
    storyTaskEnvKey(task, "REASONING"),
  ).pipe(Config.withDefault(defaults.primary.reasoning));

  return {
    primary: openRouterStoryRoute(model, reasoning),
    fallback: defaults.fallback,
  } satisfies StoryOpenRouterTaskRoute;
}, Effect.orDie);

export interface StoryModelRouting {
  readonly route: (task: StoryTask) => Effect.Effect<StoryTaskRoute>;
}

export class StoryModelRouter extends Context.Reference<StoryModelRouter>()(
  "@reintersect/background-jobs/stories/StoryModelRouter",
  { defaultValue: (): StoryModelRouting => ({ route: loadOpenRouterTaskRoute }) },
) {}

export const loadStoryTaskRoute = Effect.fn("stories.model.loadRoute")(function* (task: StoryTask) {
  const router = yield* StoryModelRouter;

  return yield* router.route(task);
});

export const storyRouteModel = (route: StoryModelRoute) =>
  route.kind === "openrouter" ? route.model : route.model.id;

export const storyRouteReasoning = (route: StoryModelRoute) =>
  route.kind === "openrouter" ? route.reasoning : (route.reasoningEffort ?? "default");

export const storyRouteProvider = (route: StoryModelRoute) =>
  route.kind === "openrouter" ? ("OpenRouter" as const) : route.modelProvider;

export const storyFallbackRoute = ({ primary, fallback }: StoryTaskRoute) =>
  Option.filter(fallback, (candidate) => storyRouteModel(candidate) !== storyRouteModel(primary));
