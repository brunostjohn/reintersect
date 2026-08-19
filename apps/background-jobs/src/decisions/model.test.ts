import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import {
  decisionCompositionModelMetadata,
  isTransientDecisionModelFailure,
} from "#decisions/model";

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

describe("decision model retry classification", () => {
  it("retries provider and transport failures", () => {
    expect(isTransientDecisionModelFailure("HttpResponseError: 429 Too Many Requests")).toBe(true);
    expect(isTransientDecisionModelFailure("TypeError: fetch failed")).toBe(true);
    expect(isTransientDecisionModelFailure("Error: socket hang up")).toBe(true);
  });

  it("does not retry contract or authentication failures", () => {
    expect(isTransientDecisionModelFailure("ParseError: Expected string")).toBe(false);
    expect(isTransientDecisionModelFailure("HttpResponseError: 401 Unauthorized")).toBe(false);
  });
});
