import { FetchHttpClient, FileSystem, Path } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Layer, Option } from "effect";
import { HOME_BRIEF_MODEL } from "#home/briefPrompt";
import { gateHomeBriefOpenRouter } from "./route";

const PRICED_CATALOG = {
  data: [{ id: HOME_BRIEF_MODEL, pricing: { prompt: "0.001", completion: "0.001" } }],
};

const UNPRICED_CATALOG = {
  data: [{ id: "openai/some-other-model", pricing: { prompt: "0.001", completion: "0.001" } }],
};

const catalogLayer = (catalog: unknown) =>
  Layer.mergeAll(
    FileSystem.layerNoop({
      exists: () => Effect.succeed(true),
      readFileString: () => Effect.succeed(JSON.stringify(catalog)),
    }),
    FetchHttpClient.layer,
    Path.layer,
  );

interface GateOptions {
  readonly capUsd: number;
  readonly allowPaid: boolean;
  readonly catalog: unknown;
}

const gate = ({ capUsd, allowPaid, catalog }: GateOptions) =>
  gateHomeBriefOpenRouter({
    capUsd,
    allowPaid,
    calls: 2,
    inputTokens: 1000,
    catalogPath: Option.some("catalog.json"),
  }).pipe(Effect.provide(catalogLayer(catalog)));

describe("gateHomeBriefOpenRouter", () => {
  it.effect("refuses without --allow-paid", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        gate({ capUsd: 100, allowPaid: false, catalog: PRICED_CATALOG }),
      );

      expect(error._tag).toBe("HomeBriefEvalError");
      expect(error.message).toContain("--allow-paid");
    }),
  );

  it.effect("refuses when the catalogue has no price for the brief model", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        gate({ capUsd: 100, allowPaid: true, catalog: UNPRICED_CATALOG }),
      );

      expect(error._tag).toBe("HomeBriefEvalError");
      expect(error.message).toContain("has no catalogue price");
    }),
  );

  it.effect("refuses an estimate above the cap", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        gate({ capUsd: 1, allowPaid: true, catalog: PRICED_CATALOG }),
      );

      expect(error._tag).toBe("HomeBriefEvalError");
      expect(error.message).toContain("$2.80 is above --cap=1");
    }),
  );

  it.effect("lets a priced run under the cap through", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        gate({ capUsd: 5, allowPaid: true, catalog: PRICED_CATALOG }),
      );

      expect(Exit.isSuccess(exit)).toBe(true);
    }),
  );
});
