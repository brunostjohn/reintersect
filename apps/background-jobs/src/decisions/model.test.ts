import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import { decisionCompositionModelMetadata } from "#decisions/model";

describe("decision model defaults", () => {
  it.effect("uses the evaluated Sonnet 5 medium composition default", () =>
    Effect.gen(function* () {
      const metadata = yield* decisionCompositionModelMetadata;

      expect(metadata).toEqual({
        model: "anthropic/claude-sonnet-5",
        reasoningEffort: "medium",
      });
    }).pipe(Effect.withConfigProvider(ConfigProvider.fromMap(new Map()))),
  );
});
