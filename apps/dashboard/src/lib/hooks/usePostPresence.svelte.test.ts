import { flushSync } from "svelte";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { usePostPresence } from "./usePostPresence.svelte";

const activity = vi.hoisted(() => ({ useRealtimeActivity: vi.fn() }));

vi.mock("$lib/realtimeActivity", () => activity);
vi.mock("$lib/stores/appStartup.svelte", () => ({ useAppStartup: () => undefined }));

interface Post {
  id: string;
  commentCount: number;
}

const createPresence = (viewing = true) => {
  const state = $state<{
    post: Post | null;
    viewers: Record<string, string[]>;
    presence?: ReturnType<typeof usePostPresence>;
  }>({ post: { id: "post-1", commentCount: 0 }, viewers: {} });
  const unregisterObserved = vi.fn((postId: string) => {
    delete state.viewers[postId];
  });
  const unregisterViewing = vi.fn();
  const registerObservedPost = vi.fn((postId: string) => () => unregisterObserved(postId));
  const registerViewingPost = vi.fn((postId: string) => () => unregisterViewing(postId));
  activity.useRealtimeActivity.mockReturnValue({
    getPostViewerMemberIds: (postId: string) => state.viewers[postId] ?? [],
    registerObservedPost,
    registerViewingPost,
  });
  const cleanup = $effect.root(() => {
    state.presence = usePostPresence(() => state.post?.id, { viewing });
  });
  onTestFinished(cleanup);
  flushSync();
  if (!state.presence) throw new Error("Expected post presence");

  state.viewers["post-1"] = ["member-2"];
  flushSync();

  return {
    cleanup,
    presence: state.presence,
    registerObservedPost,
    registerViewingPost,
    state,
    unregisterObserved,
    unregisterViewing,
  };
};

describe("usePostPresence", () => {
  it.each([true, false])(
    "preserves viewers after a same-post reply update (viewing: %s)",
    (viewing) => {
      const harness = createPresence(viewing);
      expect(harness.presence.viewerCount).toBe(1);

      harness.state.post = { id: "post-1", commentCount: 1 };
      flushSync();

      expect(harness.presence.memberIds).toEqual(["member-2"]);
      expect(harness.presence.viewerCount).toBe(1);
      expect(harness.registerObservedPost).toHaveBeenCalledExactlyOnceWith("post-1");
      expect(harness.registerViewingPost).toHaveBeenCalledTimes(viewing ? 1 : 0);
      expect(harness.unregisterObserved).not.toHaveBeenCalled();
      expect(harness.unregisterViewing).not.toHaveBeenCalled();
    },
  );

  it("switches subscriptions and viewers when navigating to another post", () => {
    const harness = createPresence();
    harness.state.post = { id: "post-2", commentCount: 0 };
    flushSync();

    expect(harness.unregisterObserved).toHaveBeenCalledExactlyOnceWith("post-1");
    expect(harness.unregisterViewing).toHaveBeenCalledExactlyOnceWith("post-1");
    expect(harness.registerObservedPost).toHaveBeenLastCalledWith("post-2");
    expect(harness.registerViewingPost).toHaveBeenLastCalledWith("post-2");
    expect(harness.presence.viewerCount).toBe(0);

    harness.state.viewers["post-2"] = ["member-3", "member-4"];
    flushSync();
    expect(harness.presence.viewerCount).toBe(2);
  });

  it("unregisters when the post disappears and subscribes again when restored", () => {
    const harness = createPresence();
    harness.state.post = null;
    flushSync();

    expect(harness.presence.viewerCount).toBe(0);
    expect(harness.unregisterObserved).toHaveBeenCalledExactlyOnceWith("post-1");
    expect(harness.unregisterViewing).toHaveBeenCalledExactlyOnceWith("post-1");

    harness.state.post = { id: "post-1", commentCount: 1 };
    flushSync();
    expect(harness.registerObservedPost).toHaveBeenCalledTimes(2);
    expect(harness.registerViewingPost).toHaveBeenCalledTimes(2);
  });

  it("unregisters both interests when disposed", () => {
    const harness = createPresence();
    harness.cleanup();

    expect(harness.unregisterObserved).toHaveBeenCalledExactlyOnceWith("post-1");
    expect(harness.unregisterViewing).toHaveBeenCalledExactlyOnceWith("post-1");
  });
});
