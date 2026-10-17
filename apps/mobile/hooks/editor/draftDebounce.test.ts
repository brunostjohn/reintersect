/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { DraftDebouncer, REMOTE_DRAFT_WINDOW } from "./draftDebounce";

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("DraftDebouncer", () => {
  it("flushes once, 500ms after the last change, by default", () => {
    const flush = jest.fn();
    const debouncer = new DraftDebouncer(flush);

    debouncer.markChanged();
    jest.advanceTimersByTime(400);
    debouncer.markChanged();
    jest.advanceTimersByTime(400);
    expect(flush).not.toHaveBeenCalled();

    jest.advanceTimersByTime(100);
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("syncs remotely 1.5s after typing stops", () => {
    const flush = jest.fn();
    const debouncer = new DraftDebouncer(flush, REMOTE_DRAFT_WINDOW);

    debouncer.markChanged();
    jest.advanceTimersByTime(1499);
    expect(flush).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("flushes at the 5s max wait while changes keep arriving inside the idle window", () => {
    const flush = jest.fn();
    const debouncer = new DraftDebouncer(flush, REMOTE_DRAFT_WINDOW);

    for (const pause of [1000, 1000, 1000, 1000, 1000]) {
      debouncer.markChanged();
      jest.advanceTimersByTime(pause);
    }

    expect(flush).toHaveBeenCalledTimes(1);
    expect(debouncer.dirty).toBe(false);
  });

  it("starts a new max-wait window after each flush", () => {
    const flush = jest.fn();
    const debouncer = new DraftDebouncer(flush, REMOTE_DRAFT_WINDOW);

    debouncer.markChanged();
    jest.advanceTimersByTime(1500);
    debouncer.markChanged();
    jest.advanceTimersByTime(1400);
    expect(flush).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(100);
    expect(flush).toHaveBeenCalledTimes(2);
  });

  it("flushes pending changes right away on flushNow", () => {
    const flush = jest.fn();
    const debouncer = new DraftDebouncer(flush);

    debouncer.markChanged();
    debouncer.flushNow();
    jest.runAllTimers();

    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("drops pending changes on discard and flushes nothing", () => {
    const flush = jest.fn();
    const debouncer = new DraftDebouncer(flush);

    debouncer.markChanged();
    debouncer.discard();
    debouncer.flushNow();
    jest.runAllTimers();

    expect(flush).not.toHaveBeenCalled();
  });
});
