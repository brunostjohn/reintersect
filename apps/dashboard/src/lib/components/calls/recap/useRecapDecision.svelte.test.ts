import type { DecisionPost } from "$lib/components/teams/postView/types";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { useRecapDecision } from "./useRecapDecision.svelte";

const mocks = vi.hoisted(() => ({
  flag: { flagValue: true },
  startDecision: vi.fn<() => Promise<boolean>>(),
  capture: vi.fn(),
}));

vi.mock("$lib/hooks", () => ({
  useFeatureFlag: () => mocks.flag,
  useStartPostDecision: () => mocks.startDecision,
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

beforeEach(() => {
  mocks.flag.flagValue = true;
  mocks.startDecision.mockReset().mockResolvedValue(true);
  mocks.capture.mockClear();
});

describe("recap decision availability", () => {
  it("keeps the action pending until known decision relations load", async () => {
    let post = $state({
      id: "post-id",
      teamId: "team-id",
      appStreamId: null,
      promotedAt: null,
      currentDecisionId: "decision-id",
      currentDecision: undefined,
      latestDecisionRunId: "run-id",
      latestDecisionRun: undefined,
    } as DecisionPost);
    const holder: { decision?: ReturnType<typeof useRecapDecision> } = {};
    const cleanup = $effect.root(() => {
      holder.decision = useRecapDecision(() => ({
        callId: "call-id",
        post,
        endedAt: 3,
        conversationHref: "/circle/post",
      }));
    });
    onTestFinished(cleanup);
    flushSync();

    const { decision } = holder;
    if (!decision) throw new Error("Missing recap decision");
    expect(decision.row).toMatchObject({ state: "make", pending: true });
    await decision.decide("make");
    expect(mocks.startDecision).not.toHaveBeenCalled();

    post = {
      ...post,
      currentDecision: {
        id: "decision-id",
        titleText: "Call decision",
        createdAt: 1,
      } as NonNullable<DecisionPost["currentDecision"]>,
      latestDecisionRun: {
        id: "run-id",
        status: "failed",
        updatedAt: Date.now(),
      } as NonNullable<DecisionPost["latestDecisionRun"]>,
    };
    flushSync();

    expect(decision.row).toMatchObject({ state: "update", pending: false, title: "Call decision" });
    await decision.decide("update");
    expect(mocks.startDecision).toHaveBeenCalledWith({
      postId: "post-id",
      teamId: "team-id",
      source: "call_recap",
      isUpdate: true,
      mode: "resolve",
    });
  });
});
