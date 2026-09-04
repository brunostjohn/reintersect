import type { ZeroMutationFailure } from "@reintersect/zero-svelte";
import { NotificationKeys } from "@reintersect/effect/schema";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useNotificationRead } from "./useNotificationRead.svelte";

interface StubMutationOptions<TArgs> {
  mutator: (args: TArgs) => unknown;
  onError?: (failure: ZeroMutationFailure, args: TArgs, context: undefined) => void | Promise<void>;
}

const mocks = vi.hoisted(() => ({
  clearActiveReadKey: vi.fn(),
  definition: vi.fn(),
  markReadByReadKey: vi.fn((args: { readKey: string }) => args),
  mutate: vi.fn(),
  setActiveReadKey: vi.fn(),
  zero: undefined as { connected: boolean } | undefined,
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    notifications: {
      markReadByReadKey: mocks.markReadByReadKey,
    },
  },
}));

vi.mock("$lib/components/notifications/readContext.svelte", () => ({
  useNotificationReadContext: () => ({
    clearActiveReadKey: mocks.clearActiveReadKey,
    setActiveReadKey: mocks.setActiveReadKey,
  }),
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => {
    if (mocks.zero === undefined) throw new Error("Zero mock was not initialized");
    return mocks.zero;
  },
  useZeroMutation: <TArgs>(definition: () => StubMutationOptions<TArgs>) => {
    mocks.definition.mockImplementation(definition);

    return {
      isPending: false,
      isPendingFor: () => false,
      mutate: (args: TArgs) => {
        mocks.mutate(args);
        definition().mutator(args);
        return Promise.resolve();
      },
    };
  },
}));

const mount = (
  readKey: () => ReturnType<typeof NotificationKeys.post> | undefined,
  connected = true,
) => {
  const connection = $state({ connected });
  mocks.zero = connection;
  const cleanup = $effect.root(() => useNotificationRead(readKey));

  flushSync();
  return { cleanup, connection };
};

afterEach(() => {
  vi.clearAllMocks();
  mocks.zero = undefined;
});

describe("useNotificationRead", () => {
  it("marks a route read key without waiting for a notification query", () => {
    const readKey = NotificationKeys.post("post-id");
    const { cleanup } = mount(() => readKey);

    expect(mocks.setActiveReadKey).toHaveBeenCalledExactlyOnceWith(readKey);
    expect(mocks.markReadByReadKey).toHaveBeenCalledExactlyOnceWith({ readKey });
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({ readKey });

    cleanup();
    expect(mocks.clearActiveReadKey).toHaveBeenCalledExactlyOnceWith(readKey);
  });

  it("waits for a connection without clearing the active read key", () => {
    const readKey = NotificationKeys.post("post-id");
    const { cleanup, connection } = mount(() => readKey, false);

    expect(mocks.setActiveReadKey).toHaveBeenCalledExactlyOnceWith(readKey);
    expect(mocks.mutate).not.toHaveBeenCalled();

    flushSync(() => {
      connection.connected = true;
    });

    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({ readKey });
    expect(mocks.clearActiveReadKey).not.toHaveBeenCalled();

    cleanup();
    expect(mocks.clearActiveReadKey).toHaveBeenCalledExactlyOnceWith(readKey);
  });

  it("marks the same read key again after it leaves and returns", () => {
    const readKey = NotificationKeys.post("post-id");
    const state = $state<{ readKey: typeof readKey | undefined }>({ readKey });
    const { cleanup } = mount(() => state.readKey);

    expect(mocks.mutate).toHaveBeenCalledTimes(1);

    flushSync(() => {
      state.readKey = undefined;
    });
    flushSync(() => {
      state.readKey = readKey;
    });

    expect(mocks.mutate).toHaveBeenCalledTimes(2);
    cleanup();
  });

  it("retries one client failure without creating a mutation loop", async () => {
    const readKey = NotificationKeys.post("post-id");
    const { cleanup } = mount(() => readKey);
    const definition = mocks.definition as unknown as () => StubMutationOptions<{
      readKey: typeof readKey;
    }>;
    const args = { readKey };

    await definition().onError?.(
      { error: new Error("client failed"), phase: "client" },
      args,
      undefined,
    );
    flushSync();
    expect(mocks.mutate).toHaveBeenCalledTimes(2);

    await definition().onError?.(
      { error: new Error("client failed again"), phase: "client" },
      args,
      undefined,
    );
    flushSync();
    expect(mocks.mutate).toHaveBeenCalledTimes(2);
    cleanup();
  });

  it("does not mutate when the route has no read key", () => {
    const { cleanup } = mount(() => undefined);

    expect(mocks.setActiveReadKey).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(mocks.markReadByReadKey).not.toHaveBeenCalled();
    expect(mocks.mutate).not.toHaveBeenCalled();

    cleanup();
    expect(mocks.clearActiveReadKey).toHaveBeenCalledExactlyOnceWith(undefined);
  });
});
