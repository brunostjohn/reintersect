// @vitest-environment jsdom

import type { MentionPinnedItem } from "./pinnedItems";
import type { MentionSearchFn, MentionSearchOptions } from "./searchContext";
import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import {
  highlightSubsequence,
  MENTION_DEFAULT_CIRCLES_LIMIT,
  MENTION_DEFAULT_PEOPLE_LIMIT,
  MentionSuggestionState,
} from "./suggestionState.svelte";

const person = { id: "member-1", type: "person" as const, text: "Fabia Becaus" };

const reintersect: MentionPinnedItem = {
  id: "reintersect",
  type: "reintersect",
  text: "Reintersect",
  subtitle: "Ask a question",
  keywords: ["rei", "fab"],
};

describe("MentionSuggestionState", () => {
  it("highlights a case-insensitive subsequence as matched and unmatched runs", () => {
    expect(highlightSubsequence("Fabia Becaus", "fbc")).toEqual([
      { text: "F", matched: true },
      { text: "a", matched: false },
      { text: "b", matched: true },
      { text: "ia Be", matched: false },
      { text: "c", matched: true },
      { text: "aus", matched: false },
    ]);
  });

  it("joins adjacent matched characters into one run", () => {
    expect(highlightSubsequence("Fabia", "fab")).toEqual([
      { text: "Fab", matched: true },
      { text: "ia", matched: false },
    ]);
  });

  it("returns the whole text as one unmatched run when the query is not a subsequence", () => {
    expect(highlightSubsequence("Fabia Becaus", "fbz")).toEqual([
      { text: "Fabia Becaus", matched: false },
    ]);
    expect(highlightSubsequence("Fabia", "")).toEqual([{ text: "Fabia", matched: false }]);
    expect(highlightSubsequence("", "fab")).toEqual([]);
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

  it("cycles the type tabs forward with Tab and backward with Shift+Tab", () => {
    const state = new MentionSuggestionState();
    const select = vi.fn();
    const types = [null, "person", "circle", "post"] as const;
    const tab = (shiftKey = false) => {
      const event = {
        key: "Tab",
        shiftKey,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      } as unknown as KeyboardEvent;

      expect(state.handleKeyDown(event, [...types], select)).toBe(true);
      expect(event.preventDefault).toHaveBeenCalledOnce();
      return state.typeFilter;
    };

    expect(tab()).toBe("person");
    expect(tab()).toBe("circle");
    expect(tab(true)).toBe("person");
    expect(tab(true)).toBeNull();
    expect(tab(true)).toBe("post");
    expect(tab()).toBeNull();
    expect(select).not.toHaveBeenCalled();
  });

  it("steps onto the first or last tab when the current filter is no longer offered", () => {
    const state = new MentionSuggestionState();

    state.typeFilter = "agentConversation";
    state.cycleType([null, "person", "circle"], 1);
    expect(state.typeFilter).toBeNull();

    state.typeFilter = "agentConversation";
    state.cycleType([null, "person", "circle"], -1);
    expect(state.typeFilter).toBe("circle");
  });

  it("keeps a held item selected and swallows navigation until it is released", () => {
    const state = new MentionSuggestionState();
    const circle = { id: "circle-1", type: "circle" as const, text: "Frens" };
    const select = vi.fn();
    const key = (name: string) =>
      ({
        key: name,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      }) as unknown as KeyboardEvent;

    state.resetResults([person, circle]);

    const [listedPerson, listedCircle] = state.items;
    const activeId = () => state.items[state.activeIndex]?.id;

    if (!(listedPerson && listedCircle)) throw new Error("expected two listed items");

    state.hold(listedCircle);

    expect(activeId()).toBe(circle.id);
    expect(state.isHeld(circle)).toBe(true);
    expect(state.isHeld(person)).toBe(false);

    const down = key("ArrowDown");

    expect(state.handleKeyDown(down, [null], select)).toBe(true);
    expect(state.handleKeyDown(key("Enter"), [null], select)).toBe(true);
    expect(state.handleKeyDown(key("Tab"), [null, "person"], select)).toBe(true);
    expect(state.handleKeyDown(key("Escape"), [null], select)).toBe(false);
    expect(down.preventDefault).toHaveBeenCalledOnce();

    state.setActiveItem(listedPerson);

    expect(activeId()).toBe(circle.id);
    expect(state.typeFilter).toBeNull();
    expect(select).not.toHaveBeenCalled();

    state.release();
    state.setActiveItem(listedPerson);

    expect(state.isHeld(circle)).toBe(false);
    expect(activeId()).toBe(person.id);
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

  it("caps the defaults to the first people and circles the adapter ranked", () => {
    const state = new MentionSuggestionState({ pinned: { items: [reintersect] } });
    const search = vi.fn(async () => []);
    const people = Array.from({ length: 40 }, (_, index) => ({
      id: `member-${index}`,
      type: "person" as const,
      text: `Person ${index}`,
    }));
    const circles = Array.from({ length: 20 }, (_, index) => ({
      id: `circle-${index}`,
      type: "circle" as const,
      text: `Circle ${index}`,
    }));

    state.runSearch("", search, () => ({ items: [...people, ...circles], loading: false }));

    expect(state.items).toEqual([
      reintersect,
      ...people.slice(0, MENTION_DEFAULT_PEOPLE_LIMIT),
      ...circles.slice(0, MENTION_DEFAULT_CIRCLES_LIMIT),
    ]);

    state.typeFilter = "circle";
    state.runSearch("", search, () => ({ items: [...people, ...circles], loading: false }));

    expect(state.items).toEqual(circles.slice(0, MENTION_DEFAULT_CIRCLES_LIMIT));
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

  it("shows partial snapshots with pinned items before the final results arrive", async () => {
    vi.useFakeTimers();
    const state = new MentionSuggestionState({ pinned: { items: [reintersect] } });
    const final = Promise.withResolvers<Awaited<ReturnType<MentionSearchFn>>>();
    const post = { id: "post-1", type: "post" as const, text: "Fab launch" };
    const search: MentionSearchFn = (_query, options) => {
      options?.onResults?.([person]);
      return final.promise;
    };

    const cancel = state.runSearch("fab", search);
    await vi.advanceTimersByTimeAsync(100);

    expect(state.items).toEqual([reintersect, person]);
    expect(state.loading).toBe(false);
    state.moveBy(1);
    final.resolve([post, person]);
    await Promise.resolve();

    expect(state.items).toEqual([reintersect, post, person]);
    expect(state.items[state.activeIndex]).toEqual(person);
    cancel?.();
    vi.useRealTimers();
  });

  it("ignores partial snapshots and final results from an aborted search", async () => {
    vi.useFakeTimers();
    const state = new MentionSuggestionState();
    const final = Promise.withResolvers<Awaited<ReturnType<MentionSearchFn>>>();
    const request: { options?: MentionSearchOptions } = {};
    const search: MentionSearchFn = (_query, options) => {
      request.options = options;
      return final.promise;
    };

    const cancel = state.runSearch("fab", search);
    await vi.advanceTimersByTimeAsync(100);
    cancel?.();
    state.runSearch("", search, () => ({ items: [reintersect], loading: false }));
    request.options?.onResults?.([person]);
    final.resolve([person]);
    await Promise.resolve();

    expect(state.items).toEqual([reintersect]);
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

  describe("pinned items", () => {
    it("puts pinned items first in the defaults without a search", () => {
      const state = new MentionSuggestionState({ pinned: { items: [reintersect] } });
      const search = vi.fn(async () => []);

      state.runSearch("", search, () => ({ items: [person], loading: false }));

      expect(state.items).toEqual([reintersect, person]);
      expect(search).not.toHaveBeenCalled();
    });

    it("shows pinned items while the defaults load", () => {
      const state = new MentionSuggestionState({ pinned: { items: [reintersect] } });

      state.runSearch(
        "",
        vi.fn(async () => []),
        () => ({ items: [], loading: true }),
      );

      expect(state.items).toEqual([reintersect]);
      expect(state.loading).toBe(true);
    });

    it("shows matching pinned items before the typed search resolves", async () => {
      vi.useFakeTimers();
      const state = new MentionSuggestionState({ pinned: { items: [reintersect] } });
      const search = vi.fn(async () => [person]);

      state.runSearch("re", search);

      expect(state.items).toEqual([reintersect]);
      expect(state.loading).toBe(true);

      await vi.advanceTimersByTimeAsync(100);

      expect(state.items).toEqual([reintersect, person]);
      expect(state.loading).toBe(false);
      vi.useRealTimers();
    });

    it("keeps a matching pinned item when the typed search fails", async () => {
      vi.useFakeTimers();
      const state = new MentionSuggestionState({ pinned: { items: [reintersect] } });
      const search = vi.fn(() => Promise.reject(new Error("search failed")));

      state.runSearch("re", search, undefined, () => [person]);
      await vi.advanceTimersByTimeAsync(100);

      expect(state.items).toEqual([reintersect]);
      expect(state.failed).toBe(true);
      expect(state.loading).toBe(false);
      vi.useRealTimers();
    });

    it("clears the results when the typed search fails without a pinned match", async () => {
      vi.useFakeTimers();
      const state = new MentionSuggestionState({ pinned: { items: [reintersect] } });
      const search = vi.fn(() => Promise.reject(new Error("search failed")));

      state.runSearch("zq", search, undefined, () => [person]);
      await vi.advanceTimersByTimeAsync(100);

      expect(state.items).toEqual([]);
      expect(state.failed).toBe(true);
      expect(state.loading).toBe(false);
      vi.useRealTimers();
    });

    it("puts pinned items before instant results", () => {
      const state = new MentionSuggestionState({ pinned: { items: [reintersect] } });

      state.runSearch(
        "fab",
        vi.fn(async () => []),
        undefined,
        () => [person],
      );

      expect(state.items).toEqual([reintersect, person]);
    });

    it("drops a pinned item once the query stops matching it", () => {
      const state = new MentionSuggestionState({ pinned: { items: [reintersect] } });
      const search = vi.fn(async () => []);

      state.runSearch("re", search);
      state.runSearch("rex", search);

      expect(state.items).toEqual([]);
    });

    it("de-duplicates pinned items against other results", () => {
      const state = new MentionSuggestionState({ pinned: { items: [reintersect] } });
      const duplicate = { id: "reintersect", type: "reintersect" as const, text: "Reintersect" };

      state.runSearch(
        "",
        vi.fn(async () => []),
        () => ({
          items: [duplicate, person],
          loading: false,
        }),
      );

      expect(state.items).toEqual([reintersect, person]);
    });

    it("hides pinned items under a type filter", async () => {
      vi.useFakeTimers();
      const state = new MentionSuggestionState({ pinned: { items: [reintersect] } });
      const search = vi.fn(async () => [person]);

      state.typeFilter = "person";
      state.runSearch("", search, () => ({ items: [person], loading: false }));

      expect(state.items).toEqual([person]);

      state.runSearch("fab", search, undefined, () => [person]);
      await vi.advanceTimersByTimeAsync(100);

      expect(state.items).toEqual([person]);
      vi.useRealTimers();
    });

    it("reads the pinned items each time a search runs", () => {
      const source = { current: [] as MentionPinnedItem[] };
      const state = new MentionSuggestionState({
        pinned: {
          get items() {
            return source.current;
          },
        },
      });
      const search = vi.fn(async () => []);

      state.runSearch("", search, () => ({ items: [person], loading: false }));

      expect(state.items).toEqual([person]);

      source.current = [reintersect];
      state.runSearch("", search, () => ({ items: [person], loading: false }));

      expect(state.items).toEqual([reintersect, person]);
    });

    it("selects a pinned item from the keyboard", () => {
      const state = new MentionSuggestionState({ pinned: { items: [reintersect] } });
      const select = vi.fn();
      const key = (name: string) =>
        ({
          key: name,
          preventDefault: vi.fn(),
          stopPropagation: vi.fn(),
        }) as unknown as KeyboardEvent;

      state.runSearch(
        "",
        vi.fn(async () => []),
        () => ({ items: [person], loading: false }),
      );
      state.handleKeyDown(key("ArrowDown"), [null], select);
      state.handleKeyDown(key("ArrowUp"), [null], select);
      state.handleKeyDown(key("Enter"), [null], select);

      expect(select).toHaveBeenCalledWith({
        id: reintersect.id,
        text: reintersect.text,
        itemType: reintersect.type,
        emoji: undefined,
        contextLabel: undefined,
      });
    });
  });
});
