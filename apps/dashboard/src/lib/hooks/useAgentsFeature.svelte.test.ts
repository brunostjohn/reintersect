import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAgentsFeature } from "./useAgentsFeature.svelte";

interface FlagResult {
  key: string;
  enabled: boolean;
  variant?: string;
}

const posthogMock = vi.hoisted(() => {
  const handlers = new Set<() => void>();
  const results = new Map<string, FlagResult>();
  const state = { identified: false };

  return {
    handlers,
    results,
    state,
    _isIdentified: vi.fn(() => state.identified),
    getFeatureFlagResult: vi.fn((key: string) => results.get(key)),
    onFeatureFlags: vi.fn((handler: () => void) => {
      handlers.add(handler);

      return () => handlers.delete(handler);
    }),
    deliver: (result: FlagResult) => {
      results.set(result.key, result);
      for (const handler of handlers) handler();
    },
  };
});

const constantsMock = vi.hoisted(() => ({ dev: false, forceNonDevFeatureFlags: false }));

vi.mock("$lib/posthog", () => ({ posthog: posthogMock }));
// The dev short-circuit would make every assertion below vacuously true, so this suite pins the
// production path where PostHog actually decides.
vi.mock("$lib/constants", () => constantsMock);

const mount = () => {
  const holder = $state<{ store?: ReturnType<typeof useAgentsFeature> }>({});
  const cleanup = $effect.root(() => {
    holder.store = useAgentsFeature();
  });

  flushSync();
  const { store } = holder;
  if (!store) throw new Error("Expected agents feature store");

  return { cleanup, store };
};

afterEach(() => {
  posthogMock.handlers.clear();
  posthogMock.results.clear();
  posthogMock.state.identified = false;
  constantsMock.dev = false;
  constantsMock.forceNonDevFeatureFlags = false;
});

describe("useAgentsFeature", () => {
  it("stays unresolved before PostHog has delivered any flags", () => {
    const { cleanup, store } = mount();

    expect(store.resolved).toBe(false);
    expect(store.enabled).toBe(false);

    cleanup();
  });

  it("stays unresolved while the user is still anonymous, even once flags arrive", () => {
    const { cleanup, store } = mount();

    posthogMock.deliver({ key: "agents", enabled: false });
    flushSync();

    expect(store.resolved).toBe(false);

    cleanup();
  });

  it("resolves as enabled once the identified user's flag is on", () => {
    const { cleanup, store } = mount();

    posthogMock.state.identified = true;
    posthogMock.deliver({ key: "agents", enabled: true });
    flushSync();

    expect(store.resolved).toBe(true);
    expect(store.enabled).toBe(true);

    cleanup();
  });

  it("resolves as disabled once the identified user's flag is off", () => {
    const { cleanup, store } = mount();

    posthogMock.state.identified = true;
    posthogMock.deliver({ key: "agents", enabled: false });
    flushSync();

    expect(store.resolved).toBe(true);
    expect(store.enabled).toBe(false);

    cleanup();
  });

  it("settles as resolved and disabled when non-dev flags are forced without PostHog", () => {
    constantsMock.forceNonDevFeatureFlags = true;

    const { cleanup, store } = mount();

    expect(store.resolved).toBe(true);
    expect(store.enabled).toBe(false);

    cleanup();
  });

  it("ignores the dev enable when non-dev flags are forced in a Playwright build", () => {
    constantsMock.dev = true;
    constantsMock.forceNonDevFeatureFlags = true;

    const { cleanup, store } = mount();

    expect(store.resolved).toBe(true);
    expect(store.enabled).toBe(false);

    cleanup();
  });

  it("still honours a PostHog enable when non-dev flags are forced", () => {
    constantsMock.forceNonDevFeatureFlags = true;

    const { cleanup, store } = mount();

    posthogMock.state.identified = true;
    posthogMock.deliver({ key: "agents", enabled: true });
    flushSync();

    expect(store.resolved).toBe(true);
    expect(store.enabled).toBe(true);

    cleanup();
  });
});
