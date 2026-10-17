import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dispatchFailureText,
  hostModeOf,
  requestedUrlOf,
  resolveInteraction,
  scheduleStaleRefresh,
} from "./interaction.ts";

const BLOCK = { id: "block", revision: 3, final: false };

describe("resolveInteraction", () => {
  it("keeps an interactive block writable when the adapter and mutations allow it", () => {
    expect(
      resolveInteraction({
        mode: { kind: "interactive" },
        block: BLOCK,
        hasActions: true,
        mutationsEnabled: true,
      }),
    ).toEqual({ kind: "interactive" });
  });

  it("passes static and host cannot-act modes through untouched", () => {
    const options = { block: BLOCK, hasActions: true, mutationsEnabled: true };

    expect(resolveInteraction({ ...options, mode: { kind: "static" } })).toEqual({
      kind: "static",
    });
    expect(
      resolveInteraction({ ...options, mode: { kind: "cannot-act", reason: "Ask an admin" } }),
    ).toEqual({ kind: "cannot-act", reason: "Ask an admin" });
  });

  it("explains a closed block before any other read-only cause", () => {
    expect(
      resolveInteraction({
        mode: { kind: "interactive" },
        block: { ...BLOCK, final: true },
        hasActions: false,
        mutationsEnabled: false,
      }),
    ).toEqual({ kind: "cannot-act", reason: "This block is closed" });
  });

  it.each([
    { hasActions: false, mutationsEnabled: true, block: BLOCK },
    { hasActions: true, mutationsEnabled: false, block: BLOCK },
    { hasActions: true, mutationsEnabled: true, block: undefined },
  ])("falls back to read only without an adapter, mutations or a block view", (options) => {
    expect(resolveInteraction({ mode: { kind: "interactive" }, ...options })).toEqual({
      kind: "cannot-act",
      reason: "You can't make changes here",
    });
  });
});

describe("scheduleStaleRefresh", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("refreshes right away once the block is already stale", () => {
    const refresh = vi.fn();

    scheduleStaleRefresh({ staleAfter: 1000, now: 5000, refresh });
    vi.advanceTimersByTime(0);

    expect(refresh).toHaveBeenCalledOnce();
  });

  it("waits until the block goes stale while it stays in view", () => {
    const refresh = vi.fn();

    scheduleStaleRefresh({ staleAfter: 61_000, now: 1000, refresh });
    vi.advanceTimersByTime(59_999);
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);

    expect(refresh).toHaveBeenCalledOnce();
  });

  it("stops waiting when the block leaves view", () => {
    const refresh = vi.fn();

    scheduleStaleRefresh({ staleAfter: 61_000, now: 1000, refresh })?.();
    vi.advanceTimersByTime(60_000);

    expect(refresh).not.toHaveBeenCalled();
  });

  it("skips deadlines too far out for a timer", () => {
    const refresh = vi.fn();

    expect(scheduleStaleRefresh({ staleAfter: 2 ** 32, now: 0, refresh })).toBeUndefined();
    vi.advanceTimersByTime(2 ** 31);

    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("hostModeOf", () => {
  it("keeps mirrors and disabled mutations static and explains editing", () => {
    expect(hostModeOf({ mutationsEnabled: false, editing: false, readOnly: false })).toEqual({
      kind: "static",
    });
    expect(hostModeOf({ mutationsEnabled: true, editing: false, readOnly: true })).toEqual({
      kind: "static",
    });
    expect(hostModeOf({ mutationsEnabled: true, editing: false, readOnly: false })).toEqual({
      kind: "interactive",
    });
    expect(hostModeOf({ mutationsEnabled: true, editing: true, readOnly: false })).toMatchObject({
      kind: "cannot-act",
    });
  });
});

describe("requestedUrlOf", () => {
  it("only hands back https urls from completed dispatches", () => {
    expect(requestedUrlOf({ status: "completed", openUrl: "https://ci.example.com/1" })).toBe(
      "https://ci.example.com/1",
    );
    expect(requestedUrlOf({ status: "completed", openUrl: "http://ci.example.com/1" })).toBe(
      undefined,
    );
    expect(requestedUrlOf({ status: "completed", openUrl: "javascript:alert(1)" })).toBe(undefined);
    expect(requestedUrlOf({ status: "failed", reason: "failed" })).toBe(undefined);
  });
});

describe("dispatchFailureText", () => {
  const RECOVERY_VERBS = ["Try", "Look", "Ask"];

  it.each(["stale", "closed", "forbidden", "unavailable", "failed"] as const)(
    "says what happened to a %s dispatch and then how to recover",
    (reason) => {
      const sentences = dispatchFailureText(reason).split(/(?<=\.)\s+/u);

      expect(sentences).toHaveLength(2);
      expect(RECOVERY_VERBS).toContain(sentences[1]?.split(" ")[0]);
    },
  );

  it("says an uninstalled app's block can't change, without asking for a retry", () => {
    const text = dispatchFailureText("uninstalled");

    expect(text).toBe("This app doesn't run here anymore, so this block can't change.");
    expect(text).not.toContain("Try");
  });
});
