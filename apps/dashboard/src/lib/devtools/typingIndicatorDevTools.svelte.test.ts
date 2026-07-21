import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { typingIndicatorDevTools } from "$lib/devtools/typingIndicatorDevTools.svelte";

beforeEach(() => {
  vi.useFakeTimers();
  typingIndicatorDevTools.selectedMemberCount = 0;
});

afterEach(() => {
  typingIndicatorDevTools.dispose();
  vi.useRealTimers();
});

describe("typingIndicatorDevTools", () => {
  it("keeps the selected count visible in fixed mode", () => {
    typingIndicatorDevTools.selectedMemberCount = 3;

    expect(vi.getTimerCount()).toBe(0);
    expect(typingIndicatorDevTools.forcedMemberCount).toBe(3);
    expect(typingIndicatorDevTools.forcedMembers).toHaveLength(3);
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
    expect(typingIndicatorDevTools.forcedMemberCount).toBe(3);
    expect(vi.getTimerCount()).toBe(0);
  });
});
