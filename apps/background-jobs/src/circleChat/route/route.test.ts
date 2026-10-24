import type { ProviderRoute, RouteRole, TaskRoute } from "#circleChat/route/types";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Option, Ref } from "effect";
import {
  DEFAULT_TASK_ROUTES,
  loadTaskRoute,
  STRUCTURING_CARD_FLEX_MODEL,
  STRUCTURING_FRONTIER_MODEL,
} from "#circleChat/route/config";
import { ProviderNotConfiguredError, ProviderUnavailableError } from "#circleChat/route/errors";
import { callWithFallback, runTaskRoute } from "#circleChat/route/run";
import {
  STRUCTURING_MAX_OUTPUT_TOKENS,
  tierRequest,
  ULTRAFAST_MAX_OUTPUT_TOKENS,
} from "#circleChat/route/tier";
import { servedRoute } from "#circleChat/route/ultrafast";

const withEnv = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(entries)));

const ML: ProviderRoute = {
  provider: "reintersect-ml",
  model: "reintersect-ml/assign",
  reasoning: "low",
};

const SONNET: ProviderRoute = {
  provider: "openrouter",
  model: "anthropic/claude-sonnet-5.5",
  reasoning: "low",
};

const route = (primary: ProviderRoute, shadow: Option.Option<ProviderRoute>): TaskRoute => ({
  task: "assign",
  primary,
  shadow,
  fallback: DEFAULT_TASK_ROUTES.assign,
});

const recordingCall =
  (calls: Ref.Ref<ReadonlyArray<string>>) => (target: ProviderRoute, role: RouteRole) =>
    Ref.update(calls, (seen) => [...seen, `${role}:${target.provider}:${target.model}`]).pipe(
      Effect.andThen(() =>
        target.provider === "reintersect-ml"
          ? Effect.fail(
              new ProviderNotConfiguredError({ provider: target.provider, task: "assign" }),
            )
          : Effect.succeed(target.model),
      ),
    );

describe("loadTaskRoute", () => {
  it.effect("uses the plan's defaults when nothing is configured", () =>
    Effect.gen(function* () {
      const assign = yield* loadTaskRoute("assign");
      const title = yield* loadTaskRoute("title");
      const link = yield* loadTaskRoute("link");

      expect(assign.primary).toEqual({
        provider: "openrouter",
        model: STRUCTURING_FRONTIER_MODEL,
        reasoning: "low",
      });
      expect(title.primary.model).toBe("openai/gpt-6-luna");
      expect(link.primary.provider).toBe("rules");
      expect(assign.shadow).toEqual(Option.none());
    }).pipe(withEnv([])),
  );

  it.effect("reads the per-task provider, model, reasoning and shadow", () =>
    Effect.gen(function* () {
      const assign = yield* loadTaskRoute("assign");

      expect(assign.primary).toEqual({
        provider: "reintersect-ml",
        model: "reintersect-ml/assign",
        reasoning: "medium",
      });
      expect(assign.shadow).toEqual(
        Option.some({ provider: "openrouter", model: SONNET.model, reasoning: "medium" }),
      );
      expect(assign.fallback).toEqual(DEFAULT_TASK_ROUTES.assign);
    }).pipe(
      withEnv([
        ["AI_STRUCTURING_ASSIGN_PROVIDER", "reintersect-ml"],
        ["AI_STRUCTURING_ASSIGN_REASONING", "medium"],
        ["AI_STRUCTURING_ASSIGN_SHADOW_PROVIDER", "openrouter"],
        ["AI_STRUCTURING_ASSIGN_SHADOW_MODEL", SONNET.model],
      ]),
    ),
  );
});

describe("service tiers", () => {
  it.effect("puts descriptions on the flex variant and keeps latency-critical tasks standard", () =>
    Effect.gen(function* () {
      const line = yield* loadTaskRoute("line");
      const status = yield* loadTaskRoute("status");

      expect(line.primary.model).toBe(STRUCTURING_CARD_FLEX_MODEL);
      expect(status.primary).toEqual(DEFAULT_TASK_ROUTES.status);
      expect(tierRequest(status.primary)).toEqual({
        maxOutputTokens: STRUCTURING_MAX_OUTPUT_TOKENS,
      });
    }).pipe(withEnv([])),
  );

  it.effect("reads a per-task tier and turns it into a provider order", () =>
    Effect.gen(function* () {
      const assign = yield* loadTaskRoute("assign");

      expect(assign.primary.tier).toBe("ultrafast");
      expect(tierRequest(assign.primary)).toEqual({
        providerOrder: ["openai/ultrafast", "openai/fast"],
        maxOutputTokens: ULTRAFAST_MAX_OUTPUT_TOKENS,
      });
      expect(tierRequest({ tier: "fast" })).toEqual({
        providerOrder: ["openai/fast"],
        maxOutputTokens: STRUCTURING_MAX_OUTPUT_TOKENS,
      });
    }).pipe(withEnv([["AI_STRUCTURING_ASSIGN_TIER", "ultrafast"]])),
  );
});

describe("the per-workspace ultrafast flag", () => {
  it.effect(
    "moves only the latency-critical tasks to their fastest tier, and only their primary",
    () =>
      Effect.gen(function* () {
        const assign = yield* loadTaskRoute("assign");
        const status = yield* loadTaskRoute("status");
        const line = yield* loadTaskRoute("line");

        expect(servedRoute(assign, true).primary.tier).toBe("ultrafast");
        expect(servedRoute(status, true).primary.tier).toBe("fast");
        expect(servedRoute(assign, true).fallback).toEqual(assign.fallback);
        expect(servedRoute(assign, false)).toEqual(assign);
        expect(servedRoute(line, true)).toEqual(line);
      }).pipe(withEnv([])),
  );
});

describe("callWithFallback", () => {
  it.effect("falls back to the shadow when the primary isn't configured", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<string>>([]);

      const routed = yield* callWithFallback({
        route: route(ML, Option.some(SONNET)),
        call: recordingCall(calls),
      });

      expect(routed).toEqual({ value: SONNET.model, route: SONNET, unavailable: Option.some(ML) });
      expect(yield* Ref.get(calls)).toEqual([
        "primary:reintersect-ml:reintersect-ml/assign",
        `primary:openrouter:${SONNET.model}`,
      ]);
    }),
  );

  it.effect("falls back to the task default when no shadow is configured", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<string>>([]);

      const routed = yield* callWithFallback({
        route: route(ML, Option.none()),
        call: recordingCall(calls),
      });

      expect(routed.route).toEqual(DEFAULT_TASK_ROUTES.assign);
      expect(routed.unavailable).toEqual(Option.some(ML));
    }),
  );

  it.effect("treats a cold start like an unavailable provider", () =>
    Effect.gen(function* () {
      const routed = yield* callWithFallback({
        route: route(ML, Option.none()),
        call: (target) =>
          target.provider === "reintersect-ml"
            ? Effect.fail(
                new ProviderUnavailableError({
                  provider: "reintersect-ml",
                  task: "assign",
                  reason: "cold_start",
                }),
              )
            : Effect.succeed(target.model),
      });

      expect(routed.value).toBe(STRUCTURING_FRONTIER_MODEL);
    }),
  );

  it.effect("keeps a real provider failure on the primary", () =>
    Effect.gen(function* () {
      const exit = yield* callWithFallback({
        route: route(DEFAULT_TASK_ROUTES.assign, Option.none()),
        call: () => Effect.fail("rate limited" as const),
      }).pipe(Effect.flip);

      expect(exit).toBe("rate limited");
    }),
  );
});

describe("runTaskRoute", () => {
  it.effect("reports an unconfigured shadow as unavailable without failing the call", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<string>>([]);

      const run = yield* runTaskRoute({
        route: route(DEFAULT_TASK_ROUTES.assign, Option.some(ML)),
        call: recordingCall(calls),
      });

      expect(run.primary.value).toBe(STRUCTURING_FRONTIER_MODEL);
      expect(run.shadow).toEqual(Option.some({ _tag: "Unavailable", route: ML }));
    }),
  );

  it.effect("never fails the call when the shadow dies", () =>
    Effect.gen(function* () {
      const run = yield* runTaskRoute({
        route: route(DEFAULT_TASK_ROUTES.assign, Option.some(SONNET)),
        call: (target, role) =>
          role === "shadow" ? Effect.die("shadow exploded") : Effect.succeed(target.model),
      });

      expect(run.primary.value).toBe(STRUCTURING_FRONTIER_MODEL);
      expect(run.shadow).toEqual(Option.some({ _tag: "Failed", route: SONNET }));
    }),
  );
});
