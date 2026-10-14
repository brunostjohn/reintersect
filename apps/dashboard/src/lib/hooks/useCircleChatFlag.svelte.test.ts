import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_STARTUP_TIMEOUT_MS } from "$lib/stores/appStartup.svelte";
import { useCircleChatFlag } from "./useCircleChatFlag.svelte";

interface FlagDelivery {
  readonly identified: boolean;
  readonly enabled: boolean | undefined;
}

const posthogMock = vi.hoisted(() => {
  const handlers = new Set<() => void>();
  const state = { identified: false, loaded: false, enabled: undefined as boolean | undefined };

  return {
    handlers,
    state,
    get flagsEndpointWasHit() {
      return state.loaded;
    },
    _isIdentified: () => state.identified,
    getFeatureFlagResult: (key: string) =>
      state.enabled === undefined ? undefined : { key, enabled: state.enabled },
    onFeatureFlags: (handler: () => void) => {
      handlers.add(handler);

      return () => handlers.delete(handler);
    },
  };
});

const constantsMock = vi.hoisted(() => ({ dev: false }));

vi.mock("$lib/posthog", () => ({ posthog: posthogMock }));
vi.mock("$lib/constants", () => constantsMock);
vi.mock("$app/state", () => ({
  page: {
    get url() {
      return new URL(`http://localhost${route.pathname}`);
    },
  },
}));

const route = $state({ pathname: "/circles/product" });

const mount = () => {
  const holder = $state<{ store?: ReturnType<typeof useCircleChatFlag> }>({});
  const cleanup = $effect.root(() => {
    holder.store = useCircleChatFlag();
  });

  flushSync();
  const { store } = holder;
  if (!store) throw new Error("Expected circle chat flag store");

  return { cleanup, store };
};

const deliver = ({ identified, enabled }: FlagDelivery) => {
  posthogMock.state.identified = identified;
  posthogMock.state.loaded = true;
  posthogMock.state.enabled = enabled;

  for (const handler of posthogMock.handlers) handler();
  flushSync();
};

afterEach(() => {
  posthogMock.handlers.clear();
  posthogMock.state.identified = false;
  posthogMock.state.loaded = false;
  posthogMock.state.enabled = undefined;
  constantsMock.dev = false;
  route.pathname = "/circles/product";
  vi.useRealTimers();
});

describe("useCircleChatFlag", () => {
  it("stays unknown until PostHog has flags for the identified member", () => {
    const { cleanup, store } = mount();

    expect(store.resolved).toBe(false);
    expect(store.flagValue).toBeUndefined();

    deliver({ identified: false, enabled: true });

    expect(store.flagValue).toBeUndefined();

    deliver({ identified: true, enabled: true });

    expect(store.resolved).toBe(true);
    expect(store.flagValue).toBe(true);
    cleanup();
  });

  it("resolves off from a disabled flag", () => {
    const { cleanup, store } = mount();

    deliver({ identified: true, enabled: false });

    expect(store.flagValue).toBe(false);
    cleanup();
  });

  it("resolves off once flags loaded without this flag", () => {
    const { cleanup, store } = mount();

    deliver({ identified: true, enabled: undefined });

    expect(store.resolved).toBe(true);
    expect(store.flagValue).toBe(false);
    cleanup();
  });

  it("trusts a cached flag for an already identified member", () => {
    posthogMock.state.identified = true;
    posthogMock.state.enabled = true;

    const { cleanup, store } = mount();

    expect(store.flagValue).toBe(true);
    cleanup();
  });

  it("reads off once flags haven't loaded by the startup timeout", () => {
    vi.useFakeTimers();

    const { cleanup, store } = mount();

    vi.advanceTimersByTime(APP_STARTUP_TIMEOUT_MS - 1);
    flushSync();

    expect(store.flagValue).toBeUndefined();

    vi.advanceTimersByTime(1);
    flushSync();

    expect(store.resolved).toBe(true);
    expect(store.flagValue).toBe(false);
    cleanup();
  });

  it("keeps a timed-out page off when the flag arrives late, and picks it up on the next page", () => {
    vi.useFakeTimers();

    const { cleanup, store } = mount();

    vi.advanceTimersByTime(APP_STARTUP_TIMEOUT_MS);
    deliver({ identified: true, enabled: true });

    expect(store.flagValue).toBe(false);

    route.pathname = "/circles/design";
    flushSync();

    expect(store.flagValue).toBe(true);
    cleanup();
  });

  it("never times out once the flag resolved in time", () => {
    vi.useFakeTimers();

    const { cleanup, store } = mount();

    deliver({ identified: true, enabled: true });
    vi.advanceTimersByTime(APP_STARTUP_TIMEOUT_MS);
    flushSync();

    expect(store.flagValue).toBe(true);
    cleanup();
  });

  it("resolves at once in development", () => {
    constantsMock.dev = true;

    const { cleanup, store } = mount();

    expect(store.resolved).toBe(true);
    expect(typeof store.flagValue).toBe("boolean");
    cleanup();
  });
});
