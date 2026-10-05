import type { ZeroMutationFailure } from "@reintersect/zero-svelte";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePostUnreadActivity } from "./usePostUnreadActivity.svelte";

interface ClearUnreadActivityArgs {
  id: string;
  postId: string;
  throughActivityId: string;
}

interface StubMutationOptions<TArgs> {
  mutator: (args: TArgs) => unknown;
  onError?: (failure: ZeroMutationFailure, args: TArgs, context: undefined) => void | Promise<void>;
  onServerFailure?: (
    failure: ZeroMutationFailure,
    args: TArgs,
    context: undefined,
  ) => void | Promise<void>;
}

const zeroMock = vi.hoisted(() => ({
  clearUnreadActivity: vi.fn((args: Record<string, unknown>) => args),
  definition: vi.fn(),
  definitions: [] as StubMutationOptions<unknown>[],
  focus: undefined as { value: boolean } | undefined,
  mutate: vi.fn(),
  openPost: vi.fn(),
  zero: undefined as { connected: boolean } | undefined,
}));

vi.mock("$lib/stores/idle.svelte", () => ({ useIsIdle: () => ({ current: false }) }));

vi.mock("./useWindowFocus.svelte", () => ({
  useWindowFocus: () => {
    if (zeroMock.focus === undefined) throw new Error("Focus mock was not initialized");
    return zeroMock.focus;
  },
}));
vi.mock("./useNotificationRead.svelte", () => ({ useNotificationRead: () => {} }));
vi.mock("$lib/stores/circleActivityVisit.svelte", () => ({
  useCircleActivityVisitContext: () => ({ openPost: zeroMock.openPost }),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: { post: { clearUnreadActivity: zeroMock.clearUnreadActivity } },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => {
    if (zeroMock.zero === undefined) throw new Error("Zero mock was not initialized");
    return zeroMock.zero;
  },
  useZeroMutation: <TArgs>(definition: () => StubMutationOptions<TArgs>) => {
    zeroMock.definition.mockImplementation(definition);

    return {
      isPending: false,
      isPendingFor: () => false,
      mutate: (args: TArgs) => {
        const config = definition();
        zeroMock.definitions.push(config as StubMutationOptions<unknown>);
        zeroMock.mutate(args);
        config.mutator(args);
        return Promise.resolve();
      },
    };
  },
}));

const mount = (
  options: () => Omit<ReturnType<Parameters<typeof usePostUnreadActivity>[0]>, "circleSlug">,
  connected = true,
) => {
  const connection = $state({ connected });
  const focus = $state({ value: true });
  zeroMock.zero = connection;
  zeroMock.focus = focus;
  const cleanup = $effect.root(() =>
    usePostUnreadActivity(() => ({ ...options(), circleSlug: "friends" })),
  );

  flushSync();
  return { cleanup, connection, focus };
};

describe("usePostUnreadActivity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    zeroMock.definitions.length = 0;
    zeroMock.focus = undefined;
    zeroMock.zero = undefined;
  });

  it("clears each observed post activity boundary once", () => {
    const state = $state<{ activityId?: string }>({});
    const { cleanup } = mount(() => ({
      post:
        state.activityId === undefined
          ? undefined
          : { feedEvent: { activitySortPath: state.activityId }, id: "post-1" },
      postId: "post-1",
    }));

    expect(zeroMock.mutate).not.toHaveBeenCalled();

    flushSync(() => {
      state.activityId = "activity-1";
    });
    expect(zeroMock.clearUnreadActivity).toHaveBeenLastCalledWith({
      id: expect.any(String),
      postId: "post-1",
      throughActivityId: "activity-1",
    });
    expect(zeroMock.mutate).toHaveBeenCalledTimes(1);
    expect(zeroMock.openPost).toHaveBeenCalledExactlyOnceWith({
      circleSlug: "friends",
      postId: "post-1",
      throughActivityId: "activity-1",
    });

    flushSync(() => {
      state.activityId = "activity-1";
    });
    expect(zeroMock.mutate).toHaveBeenCalledTimes(1);

    flushSync(() => {
      state.activityId = "activity-2";
    });
    expect(zeroMock.mutate).toHaveBeenCalledTimes(2);
    expect(zeroMock.openPost).toHaveBeenLastCalledWith({
      circleSlug: "friends",
      postId: "post-1",
      throughActivityId: "activity-2",
    });
    cleanup();
  });

  it("retries one client failure without creating a mutation loop", async () => {
    const state = $state<{ activityId?: string }>({});
    const { cleanup } = mount(() => ({
      post:
        state.activityId === undefined
          ? undefined
          : { feedEvent: { activitySortPath: state.activityId }, id: "post-1" },
      postId: "post-1",
    }));

    flushSync(() => {
      state.activityId = "activity-1";
    });
    const definition = zeroMock.definitions[0] as StubMutationOptions<ClearUnreadActivityArgs>;
    const firstArgs = zeroMock.mutate.mock.calls[0]?.[0] as ClearUnreadActivityArgs;

    await definition.onError?.(
      { error: new Error("offline"), phase: "client" },
      firstArgs,
      undefined,
    );
    flushSync();
    expect(zeroMock.mutate).toHaveBeenCalledTimes(2);

    const secondArgs = zeroMock.mutate.mock.calls[1]?.[0] as ClearUnreadActivityArgs;
    const retryDefinition = zeroMock.definitions[1] as StubMutationOptions<ClearUnreadActivityArgs>;
    await retryDefinition.onError?.(
      { error: new Error("still offline"), phase: "client" },
      secondArgs,
      undefined,
    );
    flushSync();
    expect(zeroMock.mutate).toHaveBeenCalledTimes(2);
    cleanup();
  });

  it("retries one server failure without creating a mutation loop", async () => {
    const state = $state<{ activityId?: string }>({ activityId: "activity-1" });
    const { cleanup } = mount(() => ({
      post: { feedEvent: { activitySortPath: state.activityId ?? null }, id: "post-1" },
      postId: "post-1",
    }));
    const definition = zeroMock.definitions[0] as StubMutationOptions<ClearUnreadActivityArgs>;
    const args = zeroMock.mutate.mock.calls[0]?.[0] as ClearUnreadActivityArgs;

    await definition.onServerFailure?.(
      { error: new Error("server failed"), phase: "server" },
      args,
      undefined,
    );
    flushSync();
    expect(zeroMock.mutate).toHaveBeenCalledTimes(2);

    const retryDefinition = zeroMock.definitions[1] as StubMutationOptions<ClearUnreadActivityArgs>;
    await retryDefinition.onServerFailure?.(
      { error: new Error("server failed again"), phase: "server" },
      args,
      undefined,
    );
    flushSync();
    expect(zeroMock.mutate).toHaveBeenCalledTimes(2);
    cleanup();
  });

  it("retries the same activity after focus returns", () => {
    const { cleanup, focus } = mount(() => ({
      post: { feedEvent: { activitySortPath: "activity-1" }, id: "post-1" },
      postId: "post-1",
    }));
    expect(zeroMock.mutate).toHaveBeenCalledTimes(1);

    flushSync(() => {
      focus.value = false;
    });
    flushSync(() => {
      focus.value = true;
    });

    expect(zeroMock.mutate).toHaveBeenCalledTimes(2);
    cleanup();
  });

  it.each(["activity change", "focus cycle"] as const)(
    "ignores an old failure after a %s",
    async (transition) => {
      const state = $state<{ activityId: string }>({ activityId: "activity-1" });
      const { cleanup, focus } = mount(() => ({
        post: { feedEvent: { activitySortPath: state.activityId }, id: "post-1" },
        postId: "post-1",
      }));
      const firstDefinition = zeroMock
        .definitions[0] as StubMutationOptions<ClearUnreadActivityArgs>;
      const firstArgs = zeroMock.mutate.mock.calls[0]?.[0] as ClearUnreadActivityArgs;

      if (transition === "activity change") {
        flushSync(() => {
          state.activityId = "activity-2";
        });
      } else {
        flushSync(() => {
          focus.value = false;
        });
        flushSync(() => {
          focus.value = true;
        });
      }
      expect(zeroMock.mutate).toHaveBeenCalledTimes(2);

      await firstDefinition.onServerFailure?.(
        { error: new Error("stale server failure"), phase: "server" },
        firstArgs,
        undefined,
      );
      flushSync();

      expect(zeroMock.mutate).toHaveBeenCalledTimes(2);
      cleanup();
    },
  );

  it("does not opt into a production toast", () => {
    const { cleanup } = mount(() => ({
      post: { feedEvent: { activitySortPath: "activity-1" }, id: "post-1" },
      postId: "post-1",
    }));
    const definition =
      zeroMock.definition as unknown as () => StubMutationOptions<ClearUnreadActivityArgs>;
    const args = zeroMock.mutate.mock.calls[0]?.[0] as ClearUnreadActivityArgs;

    expect(definition()).not.toHaveProperty("errorMessage");
    expect(args).toEqual({
      id: expect.any(String),
      postId: "post-1",
      throughActivityId: "activity-1",
    });
    expect(zeroMock.mutate).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it("waits for a connection before clearing unread activity", () => {
    const { cleanup, connection } = mount(
      () => ({
        post: { feedEvent: { activitySortPath: "activity-1" }, id: "post-1" },
        postId: "post-1",
      }),
      false,
    );

    expect(zeroMock.mutate).not.toHaveBeenCalled();
    expect(zeroMock.openPost).not.toHaveBeenCalled();

    flushSync(() => {
      connection.connected = true;
    });

    expect(zeroMock.mutate).toHaveBeenCalledExactlyOnceWith({
      id: expect.any(String),
      postId: "post-1",
      throughActivityId: "activity-1",
    });
    cleanup();
  });

  it("ignores a stale post while the route changes", () => {
    const { cleanup } = mount(() => ({
      post: { feedEvent: { activitySortPath: "activity-1" }, id: "post-1" },
      postId: "post-2",
    }));

    expect(zeroMock.mutate).not.toHaveBeenCalled();
    cleanup();
  });
});
