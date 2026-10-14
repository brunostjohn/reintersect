import type { StructuringTask } from "@reintersect/chat-structuring/contract";
import type { ProviderRoute, TaskRoute } from "#circleChat/route/types";
import { Effect, Option } from "effect";
import { loadTaskRoute } from "#circleChat/route/config";

const SERVICE_TIER_VARIANT = /:(floor|nitro)$/u;

export const evalRoute = ({ provider, model, reasoning }: ProviderRoute) => ({
  provider,
  model: model.replace(SERVICE_TIER_VARIANT, ""),
  reasoning,
});

export const evalTaskRoute = (route: TaskRoute) => ({
  task: route.task,
  primary: evalRoute(route.primary),
  shadow: Option.map(route.shadow, evalRoute),
  fallback: evalRoute(route.fallback),
});

export const loadEvalTaskRoute = (task: StructuringTask) =>
  Effect.map(loadTaskRoute(task), evalTaskRoute);

export const loadEvalRoute = (task: StructuringTask) =>
  Effect.map(loadEvalTaskRoute(task), ({ primary }) => primary);

export const loadCardEvalRoutes = Effect.all({
  status: loadEvalRoute("status"),
  settled: loadEvalRoute("settled"),
  title: loadEvalRoute("title"),
  line: loadEvalRoute("line"),
});

export type CardEvalRoutes = Effect.Effect.Success<typeof loadCardEvalRoutes>;
