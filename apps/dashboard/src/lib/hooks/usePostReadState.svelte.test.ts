import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePostReadState } from "./usePostReadState.svelte";

const readStateMock = vi.hoisted(() => ({
  clearUnreadActivity: vi.fn((args: Record<string, unknown>) => ({
    mutator: "post.clearUnreadActivity",
    args,
  })),
  markReadByReadKey: vi.fn((args: Record<string, unknown>) => ({
    mutator: "notifications.markReadByReadKey",
    args,
  })),
  markUnreadActivity: vi.fn((args: Record<string, unknown>) => ({
    mutator: "post.markUnreadActivity",
    args,
  })),
  mutate: vi.fn(),
  standardErrorHandler: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    notifications: { markReadByReadKey: readStateMock.markReadByReadKey },
    post: {
      clearUnreadActivity: readStateMock.clearUnreadActivity,
      markUnreadActivity: readStateMock.markUnreadActivity,
    },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: readStateMock.mutate }),
}));

vi.mock("$lib/utils", () => ({ standardErrorHandler: readStateMock.standardErrorHandler }));

const createReadState = ({
  currentActivityId,
  isUnread,
}: {
  currentActivityId: string | null;
  isUnread: boolean;
}) => {
  const onMarkRead = vi.fn();
  const state = $state<{
    currentActivityId: string | null;
    isUnread: boolean;
    readState?: ReturnType<typeof usePostReadState>;
  }>({ currentActivityId, isUnread });
  const cleanup = $effect.root(() => {
    state.readState = usePostReadState(() => ({
      currentActivityId: state.currentActivityId,
      isUnread: state.isUnread,
      onMarkRead,
      postId: "post-1",
    }));
  });

  flushSync();
  if (state.readState === undefined) throw new Error("Expected post read state");

  return { cleanup, onMarkRead, readState: state.readState };
};

describe("usePostReadState", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readStateMock.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    });
  });

  it("marks ambient activity and every durable post notification read", () => {
    const { cleanup, onMarkRead, readState } = createReadState({
      currentActivityId: "activity-2",
      isUnread: true,
    });

    readState.toggle();

    expect(readStateMock.mutate).toHaveBeenCalledWith({
      mutator: "post.clearUnreadActivity",
      args: {
        id: expect.any(String),
        postId: "post-1",
        throughActivityId: "activity-2",
      },
    });
    expect(readStateMock.mutate).toHaveBeenCalledWith({
      mutator: "notifications.markReadByReadKey",
      args: { readKey: "post::post-1" },
    });
    expect(onMarkRead).toHaveBeenCalledOnce();
    cleanup();
  });

  it("marks only ambient post activity unread", () => {
    const { cleanup, onMarkRead, readState } = createReadState({
      currentActivityId: "activity-2",
      isUnread: false,
    });

    readState.toggle();

    expect(readStateMock.mutate).toHaveBeenCalledExactlyOnceWith({
      mutator: "post.markUnreadActivity",
      args: { id: expect.any(String), postId: "post-1" },
    });
    expect(onMarkRead).not.toHaveBeenCalled();
    cleanup();
  });

  it("does not clear unread state without an observed activity boundary", () => {
    const { cleanup, readState } = createReadState({ currentActivityId: null, isUnread: true });

    expect(readState.canToggle).toBe(false);
    readState.toggle();
    expect(readStateMock.mutate).not.toHaveBeenCalled();
    cleanup();
  });
});
