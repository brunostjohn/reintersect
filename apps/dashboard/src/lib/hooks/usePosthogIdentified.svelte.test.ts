import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePosthogIdentified } from "./usePosthogIdentified.svelte";

const posthogMock = vi.hoisted(() => {
  const handlers = new Set<() => void>();
  const state = { identified: false };

  return {
    handlers,
    state,
    _isIdentified: vi.fn(() => state.identified),
    onFeatureFlags: vi.fn((handler: () => void) => {
      handlers.add(handler);

      return () => handlers.delete(handler);
    }),
    deliver: () => {
      for (const handler of handlers) handler();
    },
  };
});

vi.mock("$lib/posthog", () => ({ posthog: posthogMock }));

const mount = () => {
  const holder = $state<{ store?: ReturnType<typeof usePosthogIdentified> }>({});
  const cleanup = $effect.root(() => {
    holder.store = usePosthogIdentified();
  });

  flushSync();
  const { store } = holder;
  if (!store) throw new Error("Expected posthog identified store");

  return { cleanup, store };
};

afterEach(() => {
  posthogMock.handlers.clear();
  posthogMock.state.identified = false;
});

describe("usePosthogIdentified", () => {
  it("reports the anonymous caller as unidentified", () => {
    const { cleanup, store } = mount();

    expect(store.current).toBe(false);

    cleanup();
  });

  it("adopts an identification that landed before subscription", () => {
    posthogMock.state.identified = true;

    const { cleanup, store } = mount();

    expect(store.current).toBe(true);

    cleanup();
  });

  it("flips once PostHog identifies the caller mid-session", () => {
    const { cleanup, store } = mount();

    expect(store.current).toBe(false);

    posthogMock.state.identified = true;
    posthogMock.deliver();
    flushSync();

    expect(store.current).toBe(true);

    cleanup();
  });

  it("unsubscribes from PostHog on teardown", () => {
    const { cleanup } = mount();

    expect(posthogMock.handlers.size).toBe(1);

    cleanup();
    flushSync();

    expect(posthogMock.handlers.size).toBe(0);
  });
});
