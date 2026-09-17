import type { MemoryConsolidationGroup } from "@reintersect/agent-memory/prompts";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, Effect, Layer } from "effect";
import { vi } from "vitest";
import { consolidationVerdicts } from "#memory/consolidation/verdict";

const model = vi.hoisted(() => ({
  costs: [] as ReadonlyArray<number | null>,
  prompts: [] as string[],
}));

vi.mock("#ai", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    generateObject: ({ prompt }: { readonly prompt: string }) =>
      EffectRuntime.sync(() => {
        model.prompts.push(prompt);

        const payload: { groups: ReadonlyArray<{ groupId: string }> } = JSON.parse(
          prompt.slice(prompt.indexOf('{"groups"')),
        );
        const cost = model.costs[model.prompts.length - 1];

        return {
          value: {
            groups: payload.groups.map(({ groupId }) => ({
              groupId,
              verdict: "merge" as const,
              canonicalText: `canonical ${groupId}`,
              conflict: false,
            })),
          },
          usage: {},
          costUsd: cost === undefined ? 0 : cost,
        };
      }),
  };
});

const group = (index: number): MemoryConsolidationGroup => ({
  groupId: `g${index}`,
  memories: [
    {
      id: `m${index}a`,
      text: `The billing service runs on Railway ${index}.`,
      recordedOn: "2026-09-01",
    },
    {
      id: `m${index}b`,
      text: `The billing service runs on Railway ${index} today.`,
      recordedOn: "2026-09-11",
    },
  ],
});

const groups = (count: number) => Array.makeBy(count, group);

const testLayer = Layer.mergeAll(
  AiObservabilityDisabled,
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
);

const reset = (costs: ReadonlyArray<number | null>) =>
  Effect.sync(() => {
    model.prompts.length = 0;
    model.costs = costs;
  });

describe("consolidationVerdicts", () => {
  it.effect("asks the model once for every batch of ten groups", () =>
    Effect.gen(function* () {
      yield* reset([]);

      const result = yield* consolidationVerdicts({ capUsd: 2, groups: groups(25) });

      expect(result.modelCalls).toBe(3);
      expect(result.verdicts).toHaveLength(25);
      expect(result.stoppedByCap).toBe(false);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stops asking once the accumulated cost reaches the cap", () =>
    Effect.gen(function* () {
      yield* reset([1.5, 0.9]);

      const result = yield* consolidationVerdicts({ capUsd: 2, groups: groups(30) });

      expect(result.modelCalls).toBe(2);
      expect(result.costUsd).toBeCloseTo(2.4);
      expect(result.stoppedByCap).toBe(true);
      expect(result.verdicts).toHaveLength(20);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("never calls the model without a group", () =>
    Effect.gen(function* () {
      yield* reset([]);

      const result = yield* consolidationVerdicts({ capUsd: 2, groups: [] });

      expect(result).toStrictEqual({
        costUnknown: false,
        costUsd: 0,
        modelCalls: 0,
        stoppedByCap: false,
        verdicts: [],
      });
      expect(model.prompts).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stops the pass when the provider hands back no price", () =>
    Effect.gen(function* () {
      yield* reset([null, 0.1]);

      const result = yield* consolidationVerdicts({ capUsd: 2, groups: groups(30) });

      expect(result.modelCalls).toBe(1);
      expect(result.costUnknown).toBe(true);
      expect(result.stoppedByCap).toBe(true);
      expect(result.verdicts).toHaveLength(10);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("sends the memories of every group in the prompt payload", () =>
    Effect.gen(function* () {
      yield* reset([]);

      yield* consolidationVerdicts({ capUsd: 2, groups: groups(2) });

      expect(model.prompts).toHaveLength(1);
      expect(model.prompts[0]).toContain("You tidy the long-term memory of Reintersect's agent.");
      expect(model.prompts[0]).toContain("m0a");
      expect(model.prompts[0]).toContain("m1b");
    }).pipe(Effect.provide(testLayer)),
  );
});
