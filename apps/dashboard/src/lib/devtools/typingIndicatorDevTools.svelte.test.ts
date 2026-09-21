import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { typingIndicatorDevTools } from "$lib/devtools/typingIndicatorDevTools.svelte";

beforeEach(() => {
  vi.useFakeTimers();
  typingIndicatorDevTools.setWorkspaceMembers("workspace", [
    { id: "alex", name: "Alex" },
    { id: "jordan", name: "Jordan" },
    { id: "sam", name: "Sam" },
  ]);
  typingIndicatorDevTools.selectedMemberCount = 0;
});

afterEach(() => {
  typingIndicatorDevTools.dispose();
  vi.useRealTimers();
});

describe("typingIndicatorDevTools", () => {
  it("only exposes simulated IDs in their owning workspace", () => {
    typingIndicatorDevTools.selectedMemberCount = 2;
    expect(typingIndicatorDevTools.forcedMemberIds).toEqual(["alex", "jordan"]);

    typingIndicatorDevTools.cycling = true;
    typingIndicatorDevTools.setWorkspace("other");
    expect(typingIndicatorDevTools.selectedMemberCount).toBe(0);
    expect(typingIndicatorDevTools.workspaceMembers).toEqual([]);
    expect(typingIndicatorDevTools.forcedMemberIds).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clamps the count when workspace members disappear", () => {
    typingIndicatorDevTools.selectedMemberCount = 5;
    expect(typingIndicatorDevTools.selectedMemberCount).toBe(3);

    typingIndicatorDevTools.cycling = true;
    typingIndicatorDevTools.setWorkspaceMembers("workspace", []);
    expect(typingIndicatorDevTools.selectedMemberCount).toBe(0);
    expect(typingIndicatorDevTools.forcedMemberIds).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps the selected count visible in fixed mode", () => {
    typingIndicatorDevTools.selectedMemberCount = 3;

    expect(vi.getTimerCount()).toBe(0);
    expect(typingIndicatorDevTools.forcedMemberCount).toBe(3);
    expect(typingIndicatorDevTools.forcedMemberIds).toHaveLength(3);
  });

  it("cycles one person at a time between zero and the selected count", () => {
    typingIndicatorDevTools.selectedMemberCount = 3;
    typingIndicatorDevTools.cycling = true;

    expect(typingIndicatorDevTools.forcedMemberCount).toBe(3);

    vi.advanceTimersToNextTimer();
    expect(typingIndicatorDevTools.forcedMemberCount).toBe(2);

    vi.advanceTimersToNextTimer();
    expect(typingIndicatorDevTools.forcedMemberCount).toBe(1);

    vi.advanceTimersToNextTimer();
    expect(typingIndicatorDevTools.forcedMemberCount).toBe(0);

    vi.advanceTimersToNextTimer();
    expect(typingIndicatorDevTools.forcedMemberCount).toBe(1);

    vi.advanceTimersToNextTimer();
    vi.advanceTimersToNextTimer();
    expect(typingIndicatorDevTools.forcedMemberCount).toBe(3);
  });

  it("returns to fixed mode when zero is selected", () => {
    typingIndicatorDevTools.selectedMemberCount = 3;
    typingIndicatorDevTools.cycling = true;

    typingIndicatorDevTools.selectedMemberCount = 0;

    expect(typingIndicatorDevTools.cycling).toBe(false);
    expect(typingIndicatorDevTools.forcedMemberCount).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("disposes the active cycle", () => {
    typingIndicatorDevTools.selectedMemberCount = 3;
    typingIndicatorDevTools.cycling = true;

    typingIndicatorDevTools.dispose();

    expect(typingIndicatorDevTools.cycling).toBe(false);
    expect(typingIndicatorDevTools.forcedMemberCount).toBe(0);
    expect(typingIndicatorDevTools.workspaceMembers).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
