import { Duration } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DraftDebouncer } from "./draftDebounce";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("DraftDebouncer", () => {
  it("flushes once, 500ms after the last change, by default", () => {
    const flush = vi.fn();
    const debouncer = new DraftDebouncer(flush);

    debouncer.markChanged();
    vi.advanceTimersByTime(400);
    debouncer.markChanged();
    vi.advanceTimersByTime(400);
    expect(flush).not.toHaveBeenCalled();

    vi.advanceTimersByTime(100);
    expect(flush).toHaveBeenCalledOnce();
  });

  it("flushes at the max wait while changes keep arriving inside the idle window", () => {
    const flush = vi.fn();
    const debouncer = new DraftDebouncer(flush, {
      idle: Duration.millis(1500),
      maxWait: Duration.seconds(5),
    });

    for (const pause of [1000, 1000, 1000, 1000, 1000]) {
      debouncer.markChanged();
      vi.advanceTimersByTime(pause);
    }

    expect(flush).toHaveBeenCalledOnce();
    expect(debouncer.dirty).toBe(false);
  });

  it("starts a new max-wait window after each flush", () => {
    const flush = vi.fn();
    const debouncer = new DraftDebouncer(flush, {
      idle: Duration.millis(1500),
      maxWait: Duration.seconds(5),
    });

    debouncer.markChanged();
    vi.advanceTimersByTime(1500);
    debouncer.markChanged();
    vi.advanceTimersByTime(1400);
    expect(flush).toHaveBeenCalledOnce();

    vi.advanceTimersByTime(100);
    expect(flush).toHaveBeenCalledTimes(2);
  });

  it("drops pending changes on discard and flushes nothing", () => {
    const flush = vi.fn();
    const debouncer = new DraftDebouncer(flush);

    debouncer.markChanged();
    debouncer.discard();
    debouncer.flushNow();
    vi.runAllTimers();

    expect(flush).not.toHaveBeenCalled();
  });
});
