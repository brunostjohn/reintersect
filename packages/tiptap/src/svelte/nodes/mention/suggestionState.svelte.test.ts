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
