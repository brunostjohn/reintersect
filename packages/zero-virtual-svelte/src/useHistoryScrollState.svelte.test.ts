import { flushSync } from "svelte";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { HistoryScrollState } from "./useHistoryScrollState.svelte";

interface NavigationStub {
  currentEntry: { getState: () => unknown };
  updateCurrentEntry: (options: { state: unknown }) => void;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

const nav = {
  state: null as unknown,
  listeners: new Map<string, Set<() => void>>(),
  updates: [] as unknown[],
};

const emit = (type = "currententrychange") => {
  for (const listener of [...(nav.listeners.get(type) ?? [])]) listener();
};

const write = (next: unknown) => {
  nav.state = next;
  emit();
};

beforeEach(() => {
  nav.state = null;
  nav.listeners.clear();
  nav.updates.length = 0;

  const stub: NavigationStub = {
    currentEntry: {
      // A fresh deserialization per read, exactly like the Navigation API.
      getState: () => (nav.state === null ? null : JSON.parse(JSON.stringify(nav.state))),
    },
    updateCurrentEntry: ({ state }) => {
      nav.updates.push(state);
      nav.state = state;
    },
    addEventListener: (type, listener) => {
      const existing = nav.listeners.get(type) ?? new Set<() => void>();
      existing.add(listener);
      nav.listeners.set(type, existing);
    },
    removeEventListener: (type, listener) => {
      nav.listeners.get(type)?.delete(listener);
    },
  };
  vi.stubGlobal("navigation", stub);
});

const anchor = { index: 0, kind: "forward", startRow: undefined } as const;

const makeState = (scrollTop: number) => ({
  anchor,
  scrollTop,
  estimatedTotal: 10,
  hasReachedStart: true,
  hasReachedEnd: false,
  listContextParams: { slug: "a" },
});

describe("HistoryScrollState", () => {
  test("keeps identity stable when a sibling key changes", () => {
    nav.state = { feed: makeState(100), other: 1 };

    const cleanup = $effect.root(() => {
      const history = new HistoryScrollState<unknown>("feed");
      const seen = $derived(history.current);
      let observed: unknown;
      $effect(() => {
        observed = seen;
      });
      flushSync();

      const before = history.current;
      expect(before).not.toBeNull();

      write({ feed: makeState(100), other: 2 });
      flushSync();

      expect(history.current).toBe(before);
      void observed;
    });
    cleanup();
  });

  test("changes identity when the key's own content changes", () => {
    nav.state = { feed: makeState(100) };

    const cleanup = $effect.root(() => {
      const history = new HistoryScrollState<unknown>("feed");
      $effect(() => {
        void history.current;
      });
      flushSync();

      const before = history.current;
      write({ feed: makeState(250) });
      flushSync();

      const after = history.current;
      expect(after).not.toBe(before);
      expect(after?.scrollTop).toBe(250);
    });
    cleanup();
  });

  test("the setter merges against live state rather than a stale read", () => {
    nav.state = { a: 1 };

    const cleanup = $effect.root(() => {
      const history = new HistoryScrollState<unknown>("feed");
      nav.state = { a: 1, b: 2 };
      history.current = makeState(10);
      history.flush();
    });
    cleanup();

    expect(nav.updates).toHaveLength(1);
    expect(nav.updates[0]).toMatchObject({ a: 1, b: 2 });
  });

  test("the setter writes a structured-cloneable plain object", () => {
    const cleanup = $effect.root(() => {
      const history = new HistoryScrollState<unknown>("feed");
      const reactive = $state(makeState(42));
      history.current = reactive;
      history.flush();
    });
    cleanup();

    const written = nav.updates[0] as Record<string, unknown>;
    expect(() => structuredClone(written)).not.toThrow();
    expect(written.feed).toEqual(makeState(42));
  });

  test("holds sets in memory and commits once on flush, skipping no-op writes", () => {
    const cleanup = $effect.root(() => {
      const history = new HistoryScrollState<unknown>("feed");

      history.current = makeState(10);
      history.current = makeState(20);
      history.current = makeState(30);

      expect(nav.updates).toHaveLength(0);

      history.flush();

      expect(nav.updates).toHaveLength(1);
      expect((nav.updates[0] as Record<string, unknown>).feed).toEqual(makeState(30));

      history.current = makeState(30);
      history.flush();

      expect(nav.updates).toHaveLength(1);
    });
    cleanup();
  });

  test("reads a reactive key", () => {
    nav.state = { one: makeState(1), two: makeState(2) };

    const cleanup = $effect.root(() => {
      const key = $state({ current: "one" });
      const history = new HistoryScrollState<unknown>(() => key.current);
      $effect(() => {
        void history.current;
      });
      flushSync();

      expect(history.current?.scrollTop).toBe(1);
      key.current = "two";
      flushSync();
      expect(history.current?.scrollTop).toBe(2);
    });
    cleanup();
  });
});
