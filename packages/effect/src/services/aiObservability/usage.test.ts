import { Response } from "@effect/ai";
import { describe, expect, it } from "@effect/vitest";
import {
  usageFromAiSdk,
  usageFromEffectAi,
  usageProperties,
} from "#services/aiObservability/usage";

describe("token usage", () => {
  it("reports uncached input tokens exclusively when the AI SDK breaks them out", () => {
    expect(
      usageFromAiSdk({
        inputTokens: 100,
        inputTokenDetails: { noCacheTokens: 60, cacheReadTokens: 30, cacheWriteTokens: 10 },
        outputTokens: 20,
        outputTokenDetails: { textTokens: 15, reasoningTokens: 5 },
        totalTokens: 120,
      }),
    ).toEqual({
      inputTokens: 60,
      outputTokens: 20,
      reasoningTokens: 5,
      cacheReadInputTokens: 30,
      cacheCreationInputTokens: 10,
      cacheReportingExclusive: true,
    });
    expect(
      usageFromAiSdk({
        inputTokens: 100,
        inputTokenDetails: {
          noCacheTokens: undefined,
          cacheReadTokens: undefined,
          cacheWriteTokens: undefined,
        },
        outputTokens: 20,
        outputTokenDetails: { textTokens: undefined, reasoningTokens: undefined },
        totalTokens: 120,
      }),
    ).toMatchObject({ inputTokens: 100, cacheReportingExclusive: false });
  });

  it("maps effect ai usage inclusively", () => {
    expect(
      usageFromEffectAi(
        new Response.Usage({
          inputTokens: 12,
          outputTokens: 4,
          totalTokens: 16,
          cachedInputTokens: 3,
        }),
      ),
    ).toEqual({
      inputTokens: 12,
      outputTokens: 4,
      reasoningTokens: undefined,
      cacheReadInputTokens: 3,
      cacheReportingExclusive: false,
    });
  });

  it("only emits defined token properties", () => {
    expect(usageProperties(undefined)).toEqual({ $ai_input_tokens: 0, $ai_output_tokens: 0 });
    expect(usageProperties({ inputTokens: 1, outputTokens: 2, reasoningTokens: 3 })).toEqual({
      $ai_input_tokens: 1,
      $ai_output_tokens: 2,
      $ai_reasoning_tokens: 3,
    });
  });
});
