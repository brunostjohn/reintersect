import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePostUnreadActivity } from "./usePostUnreadActivity.svelte";

const zeroMock = vi.hoisted(() => ({
  clearUnreadActivity: vi.fn((args: Record<string, unknown>) => args),
  mutate: vi.fn(),
  standardErrorHandler: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: { post: { clearUnreadActivity: zeroMock.clearUnreadActivity } },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: zeroMock.mutate }),
}));

vi.mock("$lib/utils", () => ({ standardErrorHandler: zeroMock.standardErrorHandler }));

describe("usePostUnreadActivity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    zeroMock.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    });
  });

  it("clears each observed post activity boundary once", () => {
    const state = $state<{ activityId?: string }>({});
    const cleanup = $effect.root(() => {
      usePostUnreadActivity(() => ({
        post:
          state.activityId === undefined
            ? undefined
            : { feedEvent: { activitySortPath: state.activityId }, id: "post-1" },
        postId: "post-1",
      }));
    });

    flushSync();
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

    flushSync(() => {
      state.activityId = "activity-1";
    });
    expect(zeroMock.mutate).toHaveBeenCalledTimes(1);

    flushSync(() => {
      state.activityId = "activity-2";
    });
    expect(zeroMock.mutate).toHaveBeenCalledTimes(2);
    cleanup();
  });

  it("retries one client failure without creating a mutation loop", async () => {
    zeroMock.mutate.mockReturnValue({
      client: Promise.resolve({ type: "error" }),
      server: Promise.resolve({ type: "success" }),
    });
    const state = $state<{ activityId?: string }>({});
    const cleanup = $effect.root(() => {
      usePostUnreadActivity(() => ({
        post:
          state.activityId === undefined
            ? undefined
            : { feedEvent: { activitySortPath: state.activityId }, id: "post-1" },
        postId: "post-1",
      }));
    });

    flushSync(() => {
      state.activityId = "activity-1";
    });
    await vi.waitFor(() => expect(zeroMock.mutate).toHaveBeenCalledTimes(2));
    await Promise.resolve();
    flushSync();

    expect(zeroMock.mutate).toHaveBeenCalledTimes(2);
    expect(zeroMock.standardErrorHandler).not.toHaveBeenCalled();
    cleanup();
  });

  it("reports only authoritative failures", async () => {
    const error = new Error("server failed");
    zeroMock.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "error", error }),
    });
    const cleanup = $effect.root(() => {
      usePostUnreadActivity(() => ({
        post: { feedEvent: { activitySortPath: "activity-1" }, id: "post-1" },
        postId: "post-1",
      }));
    });

    flushSync();
    await vi.waitFor(() =>
      expect(zeroMock.standardErrorHandler).toHaveBeenCalledWith(
        "Failed to mark post activity as read",
        error,
      ),
    );

    expect(zeroMock.mutate).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it("ignores a stale post while the route changes", () => {
    const cleanup = $effect.root(() => {
      usePostUnreadActivity(() => ({
        post: { feedEvent: { activitySortPath: "activity-1" }, id: "post-1" },
        postId: "post-2",
      }));
    });

    flushSync();
    expect(zeroMock.mutate).not.toHaveBeenCalled();
    cleanup();
  });
});
