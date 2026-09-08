import { flushSync } from "svelte";
import { afterEach, expect, type Mock, test, vi } from "vitest";
import { DEFAULT_PREFETCH_TTL, usePrefetch } from "./usePrefetch.svelte";

const zeroContext = vi.hoisted(() => ({
  value: undefined as { current: { preload: Mock } } | undefined,
}));

vi.mock("./query.svelte", () => ({
  useZero: () => {
    if (!zeroContext.value) throw new Error("Missing mocked Zero context");
    return zeroContext.value;
  },
}));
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
  const { cleanup: cleanupPreload, preload } = setupZeroContext();
  const query = { name: "test-query" } as never;

  const cleanup = $effect.root(() => {
    usePrefetch(() => ({ queries: query, ttl: "30s" }));
    flushSync();

    expect(preload).toHaveBeenCalledExactlyOnceWith(query, { ttl: "30s" });
  });

  cleanup();
  expect(cleanupPreload).toHaveBeenCalledOnce();
});

test("usePrefetch disables and cleans up an active preload when queries become undefined", () => {
  const { cleanup: cleanupPreload, preload } = setupZeroContext();
  const query = { name: "test-query" } as never;

  const cleanup = $effect.root(() => {
    let enabled = $state(false);
    usePrefetch(() => ({ queries: enabled ? query : undefined }));
    flushSync();

    expect(preload).not.toHaveBeenCalled();

    enabled = true;
    flushSync();
    expect(preload).toHaveBeenCalledExactlyOnceWith(query, { ttl: DEFAULT_PREFETCH_TTL });

    enabled = false;
    flushSync();
    expect(cleanupPreload).toHaveBeenCalledOnce();
  });

  cleanup();
});
