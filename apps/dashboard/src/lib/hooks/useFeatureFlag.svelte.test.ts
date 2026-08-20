import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFeatureFlag } from "./useFeatureFlag.svelte";

interface FlagResult {
  key: string;
  enabled: boolean;
  variant?: string;
  payload?: unknown;
}

const posthogMock = vi.hoisted(() => {
  const handlers = new Set<() => void>();
  const results = new Map<string, FlagResult>();

  return {
    handlers,
    results,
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

const constantsMock = vi.hoisted(() => ({ dev: true, forceNonDevFeatureFlags: false }));

vi.mock("$lib/posthog", () => ({ posthog: posthogMock }));
vi.mock("$lib/constants", () => constantsMock);

const mount = <T>(create: () => T) => {
  const holder = $state<{ store?: T }>({});
  const cleanup = $effect.root(() => {
    holder.store = create();
  });

  flushSync();
  const { store } = holder;
  if (!store) throw new Error("Expected feature flag store");

  return { cleanup, store };
};

afterEach(() => {
  posthogMock.handlers.clear();
  posthogMock.results.clear();
  constantsMock.forceNonDevFeatureFlags = false;
});

describe("useFeatureFlag", () => {
  it("resolves an already loaded flag before its subscription effect runs", () => {
    posthogMock.results.set("agents", { key: "agents", enabled: true });

    const cleanup = $effect.root(() => {
      const store = useFeatureFlag(() => "agents");

      expect(posthogMock.onFeatureFlags).not.toHaveBeenCalled();
      expect(store.flagValue).toBe(true);
    });

    cleanup();
  });

  it("updates when flags arrive after initialization", () => {
    const { cleanup, store } = mount(() =>
      useFeatureFlag(
        () => "agents",
        () => ({ fallbackValue: false }),
      ),
    );

    expect(store.flagValue).toBe(false);

    posthogMock.deliver({ key: "agents", enabled: true });
    flushSync();

    expect(store.flagValue).toBe(true);
    cleanup();
  });

  it("prefers a resolved flag over its fallback, including a resolved false", () => {
    posthogMock.results.set("agents", { key: "agents", enabled: false });

    const { cleanup, store } = mount(() =>
      useFeatureFlag(
        () => "agents",
        () => ({ fallbackValue: true }),
      ),
    );

    expect(store.flagValue).toBe(false);
    cleanup();
  });

  it("propagates a flag flipped from enabled to disabled", () => {
    posthogMock.results.set("agents", { key: "agents", enabled: true });

    const { cleanup, store } = mount(() =>
      useFeatureFlag(
        () => "agents",
        () => ({ fallbackValue: false }),
      ),
    );

    expect(store.flagValue).toBe(true);

    posthogMock.deliver({ key: "agents", enabled: false });
    flushSync();

    expect(store.flagValue).toBe(false);
    cleanup();
  });

  it("returns the variant of a multivariate flag", () => {
    posthogMock.results.set("agentsType", {
      key: "agentsType",
      enabled: true,
      variant: "withCoding",
    });

    const { cleanup, store } = mount(() => useFeatureFlag(() => "agentsType"));

    expect(store.flagValue).toBe("withCoding");
    cleanup();
  });

  it("exposes the parsed payload of the resolved flag", () => {
    posthogMock.results.set("agents", { key: "agents", enabled: true, payload: { tier: "beta" } });

    const { cleanup, store } = mount(() => useFeatureFlag(() => "agents"));

    expect(store.flagPayload).toEqual({ tier: "beta" });
    cleanup();
  });

  it("re-reads and re-subscribes when the flag name changes", () => {
    posthogMock.results.set("agents", { key: "agents", enabled: true });
    posthogMock.results.set("agentsType", { key: "agentsType", enabled: true, variant: "base" });

    const selected = $state<{ flag: "agents" | "agentsType" }>({ flag: "agents" });
    const { cleanup, store } = mount(() => useFeatureFlag(() => selected.flag));

    expect(store.flagValue).toBe(true);
    expect(posthogMock.onFeatureFlags).toHaveBeenCalledOnce();

    selected.flag = "agentsType";
    flushSync();

    expect(store.flag).toBe("agentsType");
    expect(store.flagValue).toBe("base");
    expect(posthogMock.onFeatureFlags).toHaveBeenCalledTimes(2);
    expect(posthogMock.handlers.size).toBe(1);
    cleanup();
  });

  it("returns inDevValue while running in dev", () => {
    posthogMock.results.set("agents", { key: "agents", enabled: false });

    const { cleanup, store } = mount(() =>
      useFeatureFlag(
        () => "agents",
        () => ({ inDevValue: true, fallbackValue: false }),
      ),
    );

    expect(store.flagValue).toBe(true);
    cleanup();
  });

  it("skips inDevValue and settles at the fallback when non-dev flags are forced", () => {
    constantsMock.forceNonDevFeatureFlags = true;

    const { cleanup, store } = mount(() =>
      useFeatureFlag(
        () => "agents",
        () => ({ inDevValue: true, fallbackValue: false }),
      ),
    );

    expect(store.flagValue).toBe(false);
    expect(store.flagResolved).toBe(true);
    cleanup();
  });

  it("lets a PostHog delivery override the forced fallback", () => {
    constantsMock.forceNonDevFeatureFlags = true;

    const { cleanup, store } = mount(() =>
      useFeatureFlag(
        () => "agents",
        () => ({ inDevValue: true, fallbackValue: false }),
      ),
    );

    expect(store.flagValue).toBe(false);

    posthogMock.deliver({ key: "agents", enabled: true });
    flushSync();

    expect(store.flagValue).toBe(true);
    expect(store.flagResolved).toBe(true);
    cleanup();
  });

  it("unsubscribes when its effect root is destroyed", () => {
    const { cleanup } = mount(() =>
      useFeatureFlag(
        () => "agents",
        () => ({ fallbackValue: false }),
      ),
    );

    cleanup();
    expect(posthogMock.handlers.size).toBe(0);

    const readsWhileMounted = posthogMock.getFeatureFlagResult.mock.calls.length;
    posthogMock.deliver({ key: "agents", enabled: true });

    expect(posthogMock.getFeatureFlagResult).toHaveBeenCalledTimes(readsWhileMounted);
  });
});
