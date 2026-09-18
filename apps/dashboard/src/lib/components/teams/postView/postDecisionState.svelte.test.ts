import type { DecisionPost } from "./types";
import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import { providePostDecisionState } from "./postDecisionState.svelte";

const mocks = vi.hoisted(() => ({
  flag: { flagValue: false },
  start: vi.fn().mockResolvedValue(true),
}));

vi.mock("svelte", async (original) => ({
  ...(await original<typeof import("svelte")>()),
  setContext: (_key: unknown, value: unknown) => value,
}));
vi.mock("$lib/hooks", () => ({
  useFeatureFlag: () => mocks.flag,
  useStartPostDecision: () => mocks.start,
  useRemovePostDecision: () => vi.fn(),
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

describe("decision action availability", () => {
  it.each([false, true])("keeps existing decisions editable with creation flag %s", (enabled) => {
    mocks.flag.flagValue = enabled;
    const cleanup = $effect.root(() => {
      let post = $state({
        id: "post",
        teamId: "circle",
        currentDecision: { id: "decision" },
      } as DecisionPost);
      const decisions = providePostDecisionState(() => post);
      expect(decisions.enabled).toBe(true);
      expect(decisions.decided).toBe(true);

      const removeDecision = () => {
        post = { ...post, currentDecision: undefined };
      };
      removeDecision();
      flushSync();
      expect(decisions.enabled).toBe(enabled);
      expect(decisions.decided).toBe(false);
    });
    cleanup();
  });
});
