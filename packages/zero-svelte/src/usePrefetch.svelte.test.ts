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

const deferred = () => {
  const handlers = { resolve: () => {}, reject: (_error: unknown) => {} };
  const promise = new Promise<void>((resolve, reject) => {
    handlers.resolve = resolve;
    handlers.reject = reject;
  });

  return { promise, ...handlers };
};

test("preload completion and failure update reactive readers and ignore replaced queries", async () => {
  const first = deferred();
  const second = deferred();
  const third = deferred();
  const cleanupPreload = vi.fn();
  const preload = vi
    .fn()
    .mockReturnValueOnce({ cleanup: cleanupPreload, complete: first.promise })
    .mockReturnValueOnce({ cleanup: cleanupPreload, complete: second.promise })
    .mockReturnValueOnce({ cleanup: cleanupPreload, complete: third.promise });
  zeroContext.value = { current: { preload } };

  const input = $state({ id: 1 });
  const observed: { complete: boolean | undefined; fetching: boolean; error: unknown }[] = [];
  const cleanup = $effect.root(() => {
    const prefetch = usePrefetch(() => ({ queries: { name: `query-${input.id}` } as never }));
    $effect(() => {
      observed.push({
        complete: prefetch.complete,
        fetching: prefetch.fetching,
        error: prefetch.error,
      });
    });
    flushSync();
  });

  expect(observed.at(-1)).toEqual({ complete: false, fetching: true, error: undefined });
  first.resolve();
  await first.promise;
  flushSync();
  expect(observed.at(-1)).toEqual({ complete: true, fetching: false, error: undefined });

  input.id = 2;
  flushSync();
  input.id = 3;
  flushSync();
  second.resolve();
  await second.promise;
  flushSync();
  expect(observed.at(-1)).toEqual({ complete: false, fetching: true, error: undefined });

  const failure = new Error("Query rejected");
  third.reject(failure);
  await third.promise.catch(() => undefined);
  flushSync();
  expect(observed.at(-1)).toEqual({ complete: undefined, fetching: false, error: failure });

  cleanup();
  expect(cleanupPreload).toHaveBeenCalledTimes(3);
});
