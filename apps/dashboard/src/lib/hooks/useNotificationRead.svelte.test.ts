import type { ZeroMutationFailure } from "@reintersect/zero-svelte";
import { NotificationKeys } from "@reintersect/effect/schema";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useNotificationRead } from "./useNotificationRead.svelte";

interface StubMutationOptions<TArgs> {
  mutator: (args: TArgs) => unknown;
  onError?: (failure: ZeroMutationFailure, args: TArgs, context: undefined) => void | Promise<void>;
  onServerFailure?: (
    failure: ZeroMutationFailure,
    args: TArgs,
    context: undefined,
  ) => void | Promise<void>;
}

const mocks = vi.hoisted(() => ({
  clearActiveReadKey: vi.fn(),
  definition: vi.fn(),
  definitions: [] as StubMutationOptions<unknown>[],
  markReadByReadKey: vi.fn((args: { readKey: string }) => args),
  mutate: vi.fn(),
  revision: undefined as { value: number } | undefined,
  setActiveReadKey: vi.fn(),
  zero: undefined as { connected: boolean } | undefined,
  startup: undefined as { pending: boolean } | undefined,
}));

vi.mock("$lib/stores/appStartup.svelte", () => ({ useAppStartup: () => mocks.startup }));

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
    get readRevision() {
      if (mocks.revision === undefined) throw new Error("Read context mock was not initialized");
      return mocks.revision.value;
    },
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
        const config = definition();
        mocks.definitions.push(config as StubMutationOptions<unknown>);
        mocks.mutate(args);
        config.mutator(args);
        return Promise.resolve();
      },
    };
  },
}));

const mount = (
  readKey: () => ReturnType<typeof NotificationKeys.post> | undefined,
  connected = true,
) => {
  const connection = $state({ connected, value: 0 });
  mocks.revision = connection;
  mocks.zero = connection;
  const cleanup = $effect.root(() => useNotificationRead(readKey));

  flushSync();
  return { cleanup, connection };
};

afterEach(() => {
  vi.clearAllMocks();
  mocks.definitions.length = 0;
  mocks.revision = undefined;
  mocks.zero = undefined;
  mocks.startup = undefined;
});

describe("useNotificationRead", () => {
  it("keeps startup-covered content unread until reveal", () => {
    const startup = $state({ pending: true });
    mocks.startup = startup;
    const readKey = NotificationKeys.post("post-id");
    const { cleanup } = mount(() => readKey);
    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(mocks.setActiveReadKey).toHaveBeenCalledWith(undefined);
    flushSync(() => {
      startup.pending = false;
    });
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({ readKey });
    cleanup();
  });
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

  it("retries the same read key after the connection returns", async () => {
    const readKey = NotificationKeys.post("post-id");
    const { cleanup, connection } = mount(() => readKey);
    const firstDefinition = mocks.definitions[0] as StubMutationOptions<{
      readKey: typeof readKey;
    }>;

    flushSync(() => {
      connection.connected = false;
    });
    flushSync(() => {
      connection.connected = true;
    });
    expect(mocks.mutate).toHaveBeenCalledTimes(2);

    await firstDefinition.onServerFailure?.(
      { error: new Error("stale server failure"), phase: "server" },
      { readKey },
      undefined,
    );
    flushSync();
    expect(mocks.mutate).toHaveBeenCalledTimes(2);
    cleanup();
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
    const definition = mocks.definitions[0] as StubMutationOptions<{ readKey: typeof readKey }>;
    const args = { readKey };

    await definition.onError?.(
      { error: new Error("client failed"), phase: "client" },
      args,
      undefined,
    );
    flushSync();
    expect(mocks.mutate).toHaveBeenCalledTimes(2);

    const retryDefinition = mocks.definitions[1] as StubMutationOptions<{
      readKey: typeof readKey;
    }>;
    await retryDefinition.onError?.(
      { error: new Error("client failed again"), phase: "client" },
      args,
      undefined,
    );
    flushSync();
    expect(mocks.mutate).toHaveBeenCalledTimes(2);
    cleanup();
  });

  it("retries one server failure without creating a mutation loop", async () => {
    const readKey = NotificationKeys.post("post-id");
    const { cleanup } = mount(() => readKey);
    const definition = mocks.definitions[0] as StubMutationOptions<{ readKey: typeof readKey }>;

    await definition.onServerFailure?.(
      { error: new Error("server failed"), phase: "server" },
      { readKey },
      undefined,
    );
    flushSync();
    expect(mocks.mutate).toHaveBeenCalledTimes(2);

    const retryDefinition = mocks.definitions[1] as StubMutationOptions<{
      readKey: typeof readKey;
    }>;
    await retryDefinition.onServerFailure?.(
      { error: new Error("server failed again"), phase: "server" },
      { readKey },
      undefined,
    );
    flushSync();
    expect(mocks.mutate).toHaveBeenCalledTimes(2);
    cleanup();
  });

  it("retries the active key after a matching delivery arrives", () => {
    const readKey = NotificationKeys.post("post-id");
    const { cleanup, connection } = mount(() => readKey);

    connection.value += 1;
    flushSync();

    expect(mocks.mutate).toHaveBeenCalledTimes(2);
    cleanup();
  });

  it.each(["different", "same"] as const)(
    "ignores an old failure after returning to the %s route",
    async (destination) => {
      const firstReadKey = NotificationKeys.post("post-id");
      const secondReadKey = NotificationKeys.post("other-post-id");
      const state = $state<{ readKey: typeof firstReadKey | undefined }>({ readKey: firstReadKey });
      const { cleanup } = mount(() => state.readKey);
      const firstDefinition = mocks.definitions[0] as StubMutationOptions<{
        readKey: typeof firstReadKey;
      }>;

      flushSync(() => {
        state.readKey = undefined;
      });
      flushSync(() => {
        state.readKey = destination === "same" ? firstReadKey : secondReadKey;
      });
      expect(mocks.mutate).toHaveBeenCalledTimes(2);

      await firstDefinition.onServerFailure?.(
        { error: new Error("stale server failure"), phase: "server" },
        { readKey: firstReadKey },
        undefined,
      );
      flushSync();

      expect(mocks.mutate).toHaveBeenCalledTimes(2);
      cleanup();
    },
  );

  it("does not mutate when the route has no read key", () => {
    const { cleanup } = mount(() => undefined);

    expect(mocks.setActiveReadKey).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(mocks.markReadByReadKey).not.toHaveBeenCalled();
    expect(mocks.mutate).not.toHaveBeenCalled();

    cleanup();
    expect(mocks.clearActiveReadKey).toHaveBeenCalledExactlyOnceWith(undefined);
  });
});
