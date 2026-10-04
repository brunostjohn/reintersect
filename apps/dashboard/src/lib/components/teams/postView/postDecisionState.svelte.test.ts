import type { DecisionPost } from "./types";
import { ACTIVE_DECISION_RUN_STATUSES } from "@reintersect/decisions/utils";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { providePostDecisionState } from "./postDecisionState.svelte";

const mocks = vi.hoisted(() => ({
  flag: { flagValue: true },
  startDecision: vi.fn<() => Promise<boolean>>(),
  capture: vi.fn(),
}));

vi.mock("$lib/hooks", () => ({
  useFeatureFlag: () => mocks.flag,
  useStartPostDecision: () => mocks.startDecision,
  useRemovePostDecision: () => vi.fn(),
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

vi.mock("svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("svelte")>()),
  setContext: <T>(_key: unknown, value: T) => value,
}));

const createDecisionState = (status = "queued") => {
  const post = {
    id: "post-id",
    teamId: "team-id",
    currentDecision: undefined,
    latestDecisionRun: { id: "pending-run", status, updatedAt: Date.now() },
  } as DecisionPost;
  const holder: { state?: ReturnType<typeof providePostDecisionState> } = {};
  const cleanup = $effect.root(() => {
    holder.state = providePostDecisionState(
      () => post,
      () => true,
    );
  });
  onTestFinished(cleanup);
  flushSync();

  if (!holder.state) throw new Error("Missing decision state");

  return holder.state;
};

beforeEach(() => {
  mocks.flag.flagValue = true;
  mocks.startDecision.mockReset().mockResolvedValue(true);
  mocks.capture.mockClear();
});

describe("post decision resolution", () => {
  it.each(ACTIVE_DECISION_RUN_STATUSES)(
    "allows a reply to replace a %s decision run",
    async (status) => {
      const state = createDecisionState(status);

      expect(state.pending).toBe(true);
      await expect(
        state.resolve({ mode: "reply_and_resolve", replyId: "reply-id" }, "reply_and_resolve"),
      ).resolves.toBe(true);
      expect(mocks.startDecision).toHaveBeenCalledWith({
        postId: "post-id",
        teamId: "team-id",
        source: "reply_and_resolve",
        isUpdate: false,
        mode: "reply_and_resolve",
        replyId: "reply-id",
      });
      expect(mocks.capture).not.toHaveBeenCalled();
    },
  );

  it("keeps ordinary resolution blocked while a decision run is pending", async () => {
    const state = createDecisionState();

    await expect(state.resolve({ mode: "resolve" }, "resolve_dialog")).resolves.toBe(false);
    expect(mocks.startDecision).not.toHaveBeenCalled();
    expect(mocks.capture).toHaveBeenCalledWith("decision_request_blocked", {
      post_id: "post-id",
      source: "resolve_dialog",
    });
  });

  it("blocks duplicate reply resolution until the local request settles", async () => {
    const start = Promise.withResolvers<boolean>();
    mocks.startDecision.mockReturnValueOnce(start.promise);
    const state = createDecisionState("published");
    const resolution = { mode: "reply_and_resolve", replyId: "reply-id" } as const;
    const first = state.resolve(resolution, "reply_and_resolve");

    expect(state.pending).toBe(true);
    await expect(state.resolve(resolution, "reply_and_resolve")).resolves.toBe(false);
    expect(mocks.startDecision).toHaveBeenCalledTimes(1);
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("decision_request_blocked", {
      post_id: "post-id",
      source: "reply_and_resolve",
    });

    start.resolve(true);
    await expect(first).resolves.toBe(true);
    await expect(state.resolve(resolution, "reply_and_resolve")).resolves.toBe(true);
    expect(mocks.startDecision).toHaveBeenCalledTimes(2);
  });
});

describe("decision action availability", () => {
  it.each(["resolve_dialog", "alt_click"] as const)(
    "blocks %s while a known decision relation is loading",
    async (source) => {
      let post = $state({
        id: "post-id",
        teamId: "team-id",
        currentDecisionId: "decision-id",
        currentDecision: undefined,
        latestDecisionRunId: null,
        latestDecisionRun: undefined,
      } as DecisionPost);
      const holder: { state?: ReturnType<typeof providePostDecisionState> } = {};
      const cleanup = $effect.root(() => {
        holder.state = providePostDecisionState(
          () => post,
          () => true,
        );
      });
      onTestFinished(cleanup);
      flushSync();

      const { state } = holder;
      if (!state) throw new Error("Missing decision state");
      expect(state.loading).toBe(true);
      expect(state.decided).toBe(true);
      await expect(state.resolve({ mode: "resolve" }, source)).resolves.toBe(false);
      expect(mocks.startDecision).not.toHaveBeenCalled();

      post = {
        ...post,
        currentDecision: { id: "decision-id" } as NonNullable<DecisionPost["currentDecision"]>,
      };
      flushSync();
      expect(state.loading).toBe(false);
      await expect(state.resolve({ mode: "resolve" }, source)).resolves.toBe(true);
      expect(mocks.startDecision).toHaveBeenCalledWith(expect.objectContaining({ isUpdate: true }));
    },
  );

  it.each([false, true])("keeps existing decisions editable with creation flag %s", (enabled) => {
    mocks.flag.flagValue = enabled;
    const cleanup = $effect.root(() => {
      let post = $state({
        id: "post",
        teamId: "circle",
        currentDecision: { id: "decision" },
      } as DecisionPost);
      const decisions = providePostDecisionState(
        () => post,
        () => true,
      );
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

  it("offers no decision actions on a read-only connected copy", () => {
    const cleanup = $effect.root(() => {
      const circle = $state({ writable: true });
      const decisions = providePostDecisionState(
        () =>
          ({ id: "post", teamId: "circle", currentDecision: { id: "decision" } }) as DecisionPost,
        () => circle.writable,
      );
      expect(decisions.enabled).toBe(true);

      circle.writable = false;
      flushSync();
      expect(decisions.enabled).toBe(false);
      expect(decisions.decided).toBe(true);
    });
    cleanup();
  });
});
