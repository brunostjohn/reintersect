import { Response } from "@effect/ai";
import { describe, expect, it } from "vitest";
import { combineDecisionModelUsage, modelResponseUsage } from "#decisions/modelUsage";

describe("decision model usage", () => {
  it("normalizes provider usage without inventing missing counters", () => {
    const usage = modelResponseUsage(
      new Response.Usage({
        inputTokens: 120,
        outputTokens: 45,
        totalTokens: 170,
        reasoningTokens: 5,
        cachedInputTokens: undefined,
      }),
      0.0042,
    );

    expect(usage).toEqual({
      calls: 1,
      costUsd: 0.0042,
      inputTokens: 120,
      outputTokens: 45,
      totalTokens: 170,
      reasoningTokens: 5,
      cachedInputTokens: null,
    });
  });

  it("combines initial and repair usage", () => {
    const usage = combineDecisionModelUsage([
      {
        calls: 1,
        costUsd: 0.0042,
        inputTokens: 120,
        outputTokens: 45,
        totalTokens: 170,
        reasoningTokens: 5,
        cachedInputTokens: 20,
      },
      {
        calls: 1,
        costUsd: 0.0058,
        inputTokens: 160,
        outputTokens: 55,
        totalTokens: 220,
        reasoningTokens: 5,
        cachedInputTokens: 40,
      },
    ]);

    expect(usage).toMatchObject({
      calls: 2,
      inputTokens: 280,
      outputTokens: 100,
      totalTokens: 390,
      reasoningTokens: 10,
      cachedInputTokens: 60,
    });
    expect(usage.costUsd).toBeCloseTo(0.01);
  });

  it("keeps an aggregate counter unknown when any call omits it", () => {
    const usage = combineDecisionModelUsage([
      {
        calls: 1,
        costUsd: null,
        inputTokens: 120,
        outputTokens: 45,
        totalTokens: 165,
        reasoningTokens: null,
        cachedInputTokens: null,
      },
    ]);

    expect(usage.reasoningTokens).toBeNull();
    expect(usage.cachedInputTokens).toBeNull();
    expect(usage.costUsd).toBeNull();
  });
});
