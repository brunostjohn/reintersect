// @vitest-environment jsdom

import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import { highlightSubsequence, MentionSuggestionState } from "./suggestionState.svelte";

const person = { id: "member-1", type: "person" as const, text: "Fabia Becaus" };

describe("MentionSuggestionState", () => {
  it("highlights a case-insensitive subsequence", () => {
    const highlighted = highlightSubsequence("Fabia Becaus", "fbc");
    expect(highlighted.filter(({ matched }) => matched).map(({ character }) => character)).toEqual([
      "F",
      "b",
      "c",
    ]);
  });

  it("owns keyboard selection and filter transitions", () => {
    const state = new MentionSuggestionState();
    state.resetResults([person]);
    const select = vi.fn();
    const event = {
      key: "Enter",
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as KeyboardEvent;

    expect(state.handleKeyDown(event, [null], select)).toBe(true);
    expect(select).toHaveBeenCalledWith({
      id: person.id,
      text: person.text,
      itemType: person.type,
      emoji: undefined,
      contextLabel: undefined,
    });
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(event.stopPropagation).toHaveBeenCalledOnce();
    expect(state.handleKeyDown({ key: "Escape" } as KeyboardEvent, [null], select)).toBe(false);
  });

  it("keeps the highlighted item when refreshed results still contain it", () => {
    const state = new MentionSuggestionState();
    const people = Array.from({ length: 4 }, (_, index) => ({
      id: `member-${index}`,
      type: "person" as const,
      text: `Person ${index}`,
    }));

    state.resetResults(people);
    state.moveBy(2);
    state.resetResults([...people].reverse());

    expect(state.items[state.activeIndex]?.id).toBe("member-2");
  });

  it("falls back to the first item when the highlighted item is filtered out", () => {
    const state = new MentionSuggestionState();
    const circle = { id: "circle-1", type: "circle" as const, text: "Frens" };

    state.resetResults([person, circle]);
    state.moveBy(1);
    state.resetResults([person]);

    expect(state.activeIndex).toBe(0);
  });

  it("shows default people and circles before a query", () => {
    const state = new MentionSuggestionState();
    const circle = { id: "circle-1", type: "circle" as const, text: "Frens" };
    const search = vi.fn(async () => []);

    state.runSearch("", search, () => ({ items: [person, circle], loading: false }));

    expect(state.items).toEqual([person, circle]);
    expect(search).not.toHaveBeenCalled();

    state.typeFilter = "person";
    state.runSearch("", search, () => ({ items: [person, circle], loading: false }));

    expect(state.items).toEqual([person]);
  });

  it("shows a skeleton until default items are complete", () => {
    const state = new MentionSuggestionState();
    const search = vi.fn(async () => []);

    state.runSearch("", search, () => ({ items: [], loading: true }));

    expect(state.items).toEqual([]);
    expect(state.loading).toBe(true);

    state.runSearch("", search, () => ({ items: [person], loading: false }));

    expect(state.items).toEqual([person]);
    expect(state.loading).toBe(false);
  });

  it("hides default items while Zero resyncs", () => {
    const state = new MentionSuggestionState();
    const search = vi.fn(async () => []);
    const circle = { id: "circle-1", type: "circle" as const, text: "Frens" };

    state.runSearch("", search, () => ({ items: [person, circle], loading: false }));
    state.runSearch("", search, () => ({ items: [person], loading: true }));

    expect(state.items).toEqual([]);
    expect(state.loading).toBe(true);
  });

  it("hides default items while a typed search is pending", () => {
    const state = new MentionSuggestionState();
    const search = vi.fn(async () => []);

    state.runSearch("", search, () => ({ items: [person], loading: false }));
    state.runSearch("fab", search);

    expect(state.items).toEqual([]);
    expect(state.loading).toBe(true);
  });

  it("keeps previous typed results while the next search is pending", async () => {
    vi.useFakeTimers();
    const state = new MentionSuggestionState();
    const search = vi.fn(async () => [person]);

    state.runSearch("fa", search);
    await vi.advanceTimersByTimeAsync(100);

    expect(state.items).toEqual([person]);

    state.runSearch("fab", search);

    expect(state.items).toEqual([person]);
    expect(state.loading).toBe(true);
    vi.useRealTimers();
  });

  it("renders instant items while the async search is pending, then replaces them", async () => {
    vi.useFakeTimers();
    const state = new MentionSuggestionState();
    const post = { id: "post-1", type: "post" as const, text: "Fab launch" };
    const search = vi.fn(async () => [post, person]);
    const instant = vi.fn(() => [person]);

    state.runSearch("fab", search, undefined, instant);

    expect(instant).toHaveBeenCalledWith("fab", { types: undefined });
    expect(state.items).toEqual([person]);
    expect(state.loading).toBe(true);

    await vi.advanceTimersByTimeAsync(100);

    expect(state.items).toEqual([post, person]);
    expect(state.loading).toBe(false);
    vi.useRealTimers();
  });

  it("drops kept items of the old type when the type filter changes", async () => {
    vi.useFakeTimers();
    const state = new MentionSuggestionState();
    const circle = { id: "circle-1", type: "circle" as const, text: "Fab circle" };
    const search = vi.fn(async () => [person, circle]);

    state.runSearch("fab", search);
    await vi.advanceTimersByTimeAsync(100);

    expect(state.items).toEqual([person, circle]);

    state.typeFilter = "circle";
    state.runSearch("fab", search);

    expect(state.items).toEqual([]);
    expect(state.loading).toBe(true);

    state.runSearch("fab", search, undefined, () => [circle]);

    expect(state.items).toEqual([circle]);
    vi.useRealTimers();
  });

  it("does not retrigger an effect when empty-query defaults replace results", () => {
    const state = new MentionSuggestionState();
    const search = vi.fn(async () => []);
    const runCount = { current: 0 };
    const cleanup = $effect.root(() => {
      $effect(() => {
        runCount.current += 1;
        state.runSearch("", search, () => ({ items: [person], loading: false }));
      });
    });

    flushSync();

    expect(runCount.current).toBe(1);
    cleanup();
  });

  it("aborts stale searches before they can replace results", async () => {
    vi.useFakeTimers();
    const state = new MentionSuggestionState();
    let release: ((items: (typeof person)[]) => void) | undefined;
    const search = vi.fn(
      () =>
        new Promise<(typeof person)[]>((resolve) => {
          release = resolve;
        }),
    );

    const cancel = state.runSearch("fab", search);
    await vi.advanceTimersByTimeAsync(100);
    cancel?.();
    release?.([person]);
    await Promise.resolve();

    expect(state.items).toEqual([]);
    vi.useRealTimers();
  });
});
