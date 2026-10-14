import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Option } from "effect";
import { STRUCTURING_CARD_MODEL } from "#circleChat/route/config";
import { localUltrafastDecision } from "#circleChat/route/ultrafast";
import { evalRoute, loadCardEvalRoutes, loadEvalTaskRoute } from "#evals/structuring/routes";
import { MemoryFeatureGateOverride } from "#memory/flag";

const withEnv = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(entries)));

describe("eval routes", () => {
  it("never runs an eval on a paid or flex tier", () => {
    expect(
      evalRoute({
        provider: "openrouter",
        model: "openai/gpt-6.1-sol:nitro",
        reasoning: "low",
        tier: "ultrafast",
      }),
    ).toEqual({ provider: "openrouter", model: "openai/gpt-6.1-sol", reasoning: "low" });
    expect(
      evalRoute({ provider: "openrouter", model: "openai/gpt-6-luna:floor", reasoning: "low" }),
    ).toEqual({ provider: "openrouter", model: STRUCTURING_CARD_MODEL, reasoning: "low" });
  });

  it.effect("follows the per-task env so a bake-off arm is one variable", () =>
    Effect.gen(function* () {
      const routes = yield* loadCardEvalRoutes;
      const assign = yield* loadEvalTaskRoute("assign");

      expect(routes.status).toEqual({
        provider: "openrouter",
        model: STRUCTURING_CARD_MODEL,
        reasoning: "none",
      });
      expect(routes.line.model).toBe(STRUCTURING_CARD_MODEL);
      expect(assign.primary).not.toHaveProperty("tier");
      expect(assign.shadow).toEqual(Option.none());
    }).pipe(
      withEnv([
        ["AI_STRUCTURING_STATUS_MODEL", STRUCTURING_CARD_MODEL],
        ["AI_STRUCTURING_STATUS_REASONING", "none"],
        ["AI_STRUCTURING_ASSIGN_TIER", "ultrafast"],
      ]),
    ),
  );

  it.effect("ignores the per-workspace ultrafast flag even where it is on", () =>
    Effect.gen(function* () {
      expect(yield* localUltrafastDecision).toEqual(Option.some(true));

      const assign = yield* loadEvalTaskRoute("assign");
      const routes = yield* loadCardEvalRoutes;

      expect(assign.primary).not.toHaveProperty("tier");
      expect(routes.status).not.toHaveProperty("tier");
      expect(routes.settled).not.toHaveProperty("tier");
    }).pipe(
      Effect.locally(MemoryFeatureGateOverride, true),
      withEnv([["AI_STRUCTURING_ULTRAFAST_LOCAL", "true"]]),
    ),
  );
});
