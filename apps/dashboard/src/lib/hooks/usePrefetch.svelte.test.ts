import { flushSync } from "svelte";
import { afterEach, expect, type Mock, test, vi } from "vitest";

const zeroContext = vi.hoisted(() => ({
  value: undefined as { current: { preload: Mock } } | undefined,
}));

vi.mock("$lib/components/zero", () => ({
  useZeroGeneric: () => {
    if (!zeroContext.value) throw new Error("Missing mocked Zero context");
    return zeroContext.value;
  },
}));

import { DEFAULT_PREFETCH_TTL, usePrefetch } from "./usePrefetch.svelte";

afterEach(() => {
  vi.resetAllMocks();
  zeroContext.value = undefined;
});

function setupZeroContext() {
  const cleanup = vi.fn();
  const preload = vi.fn(() => ({ cleanup, complete: Promise.resolve() }));

  zeroContext.value = { current: { preload } };

  return { cleanup, preload };
}

test("usePrefetch defaults omitted ttl to a non-zero TTL", () => {
  const { preload } = setupZeroContext();
  const query = { name: "test-query" } as never;

  const cleanup = $effect.root(() => {
    usePrefetch(() => ({ queries: query }));
    flushSync();

    expect(preload).toHaveBeenCalledExactlyOnceWith(query, { ttl: DEFAULT_PREFETCH_TTL });
  });

  cleanup();
});

test("usePrefetch preserves explicit ttl", () => {
  const { preload } = setupZeroContext();
  const query = { name: "test-query" } as never;

  const cleanup = $effect.root(() => {
    usePrefetch(() => ({ queries: query, ttl: "30s" }));
    flushSync();

    expect(preload).toHaveBeenCalledExactlyOnceWith(query, { ttl: "30s" });
  });

  cleanup();
});
