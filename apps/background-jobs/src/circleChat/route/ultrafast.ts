import type { StructuringTask } from "@reintersect/chat-structuring/contract";
import type { TaskRoute } from "./types.ts";
import { dev } from "@reintersect/effect";
import { CIRCLE_CHAT_STRUCTURING_ULTRAFAST_FLAG } from "@reintersect/effect/schema/circleChat";
import { Array, Config, Effect, FiberRef, Option } from "effect";
import { evaluateOrganizationFlag, MemoryFeatureGateOverride } from "#memory/flag";
import { STRUCTURING_FRONTIER_MODEL } from "./config.ts";

export const ULTRAFAST_TASKS: ReadonlyArray<StructuringTask> = ["assign", "status", "settled"];

export const ULTRAFAST_MODELS: ReadonlyArray<string> = [STRUCTURING_FRONTIER_MODEL];

const localUltrafast = Config.boolean("AI_STRUCTURING_ULTRAFAST_LOCAL").pipe(
  Config.withDefault(false),
  Effect.orDie,
);

const inPlaywright = Config.boolean("IN_PLAYWRIGHT").pipe(Config.withDefault(false), Effect.orDie);

export const localUltrafastDecision = Effect.gen(function* () {
  const local = dev || (yield* inPlaywright) || (yield* FiberRef.get(MemoryFeatureGateOverride));

  return local ? Option.some(yield* localUltrafast) : Option.none<boolean>();
});

export const structuringUltrafast = Effect.fn("circleChat.route.ultrafast")(function* (
  organizationId: string,
) {
  const decided = yield* localUltrafastDecision;

  if (Option.isSome(decided)) return decided.value;

  return yield* evaluateOrganizationFlag({
    flag: CIRCLE_CHAT_STRUCTURING_ULTRAFAST_FLAG,
    organizationId,
  });
});

export const servedRoute = (route: TaskRoute, ultrafast: boolean): TaskRoute =>
  ultrafast && Array.contains(ULTRAFAST_TASKS, route.task)
    ? {
        ...route,
        primary: {
          ...route.primary,
          tier: Array.contains(ULTRAFAST_MODELS, route.primary.model) ? "ultrafast" : "fast",
        },
      }
    : route;
