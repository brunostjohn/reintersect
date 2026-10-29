import type { StoryModelRoute } from "#stories/model/routes";
import { openRouterCostUsd } from "@reintersect/effect/ai";
import { Array, Option } from "effect";

export interface PricedStep {
  readonly providerMetadata?: unknown;
}

export const SUBSCRIPTION_CALL_COST_USD = 0;

export const addCostUsd = (left: Option.Option<number>, right: Option.Option<number>) =>
  Option.orElse(
    Option.zipWith(left, right, (a, b) => a + b),
    () => Option.orElse(left, () => right),
  );

export const stepsCostUsd = (steps: ReadonlyArray<PricedStep>) =>
  Array.reduce(steps, Option.none<number>(), (total, step) =>
    addCostUsd(total, openRouterCostUsd(step.providerMetadata)),
  );

export const routeCostUsd = (route: StoryModelRoute, steps: ReadonlyArray<PricedStep>) =>
  route.kind === "subscription" ? Option.some(SUBSCRIPTION_CALL_COST_USD) : stepsCostUsd(steps);
