import { cleanup, render } from "@testing-library/svelte";
import { flushSync, tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PostReadFocus from "./PostReadFocus.test.svelte";

const mocks = vi.hoisted(() => ({
  clearUnreadActivity: vi.fn(),
  markReadByReadKey: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    post: { clearUnreadActivity: mocks.clearUnreadActivity },
    notifications: { markReadByReadKey: mocks.markReadByReadKey },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ connected: true }),
  useZeroMutation: <TArgs>(definition: () => { mutator: (args: TArgs) => unknown }) => ({
    mutate: (args: TArgs) => {
      definition().mutator(args);
      return Promise.resolve();
    },
  }),
}));

vi.mock("$app/navigation", () => ({ beforeNavigate: () => {} }));
vi.mock("$lib/stores/circleActivityVisit.svelte", () => ({
  useCircleActivityVisitContext: () => ({ openPost: vi.fn() }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const post = { feedEvent: { activitySortPath: "activity-1" }, id: "post-1" };

describe("post view focus", () => {
  it.each(["hidden", "unfocused"] as const)(
    "waits for focus when a post opens in a %s window",
    async (state) => {
      vi.mocked(document.hasFocus).mockReturnValue(false);
      if (state === "hidden") {
        vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      }
      render(PostReadFocus, { options: () => ({ post, postId: post.id }) });
      await tick();

      expect(mocks.clearUnreadActivity).not.toHaveBeenCalled();
      expect(mocks.markReadByReadKey).not.toHaveBeenCalled();

      vi.mocked(document.hasFocus).mockReturnValue(true);
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
      await tick();

      expect(mocks.clearUnreadActivity).toHaveBeenCalledExactlyOnceWith({
        id: expect.any(String),
        postId: "post-1",
        throughActivityId: "activity-1",
      });
      expect(mocks.markReadByReadKey).toHaveBeenCalledExactlyOnceWith({ readKey: "post::post-1" });
    },
  );

  it("keeps background activity unread and catches up once on return", async () => {
    const currentPost = $state({ ...post, feedEvent: { ...post.feedEvent } });
    render(PostReadFocus, { options: () => ({ post: currentPost, postId: post.id }) });
    await tick();

    expect(mocks.clearUnreadActivity).toHaveBeenCalledTimes(1);
    expect(mocks.markReadByReadKey).toHaveBeenCalledTimes(1);

    vi.mocked(document.hasFocus).mockReturnValue(false);
    window.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(0);
    await tick();
    flushSync(() => {
      currentPost.feedEvent.activitySortPath = "activity-2";
    });
    flushSync(() => {
      currentPost.feedEvent.activitySortPath = "activity-3";
    });

    expect(mocks.clearUnreadActivity).toHaveBeenCalledTimes(1);
    expect(mocks.markReadByReadKey).toHaveBeenCalledTimes(1);

    vi.mocked(document.hasFocus).mockReturnValue(true);
    window.dispatchEvent(new Event("focus"));
    await tick();

    expect(mocks.clearUnreadActivity).toHaveBeenCalledTimes(2);
    expect(mocks.clearUnreadActivity).toHaveBeenLastCalledWith({
      id: expect.any(String),
      postId: "post-1",
      throughActivityId: "activity-3",
    });
    expect(mocks.markReadByReadKey).toHaveBeenCalledTimes(2);
  });

  it.each(["pointermove", "keydown"])(
    "pauses post and reply reads while idle and resumes on %s",
    async (eventName) => {
      const currentPost = $state({ ...post, feedEvent: { ...post.feedEvent } });
      const { component } = render(PostReadFocus, {
        options: () => ({ post: currentPost, postId: post.id }),
      });
      await tick();

      expect(component.canMarkRepliesRead()).toBe(true);
      vi.advanceTimersByTime(60_000);
      await tick();
      expect(component.canMarkRepliesRead()).toBe(false);
      flushSync(() => {
        currentPost.feedEvent.activitySortPath = "quiet-activity";
      });

      expect(mocks.clearUnreadActivity).toHaveBeenCalledTimes(1);
      expect(mocks.markReadByReadKey).toHaveBeenCalledTimes(1);

      window.dispatchEvent(new Event(eventName));
      await tick();

      expect(component.canMarkRepliesRead()).toBe(true);
      expect(mocks.markReadByReadKey).toHaveBeenCalledTimes(2);
      expect(mocks.clearUnreadActivity).toHaveBeenCalledTimes(2);
      expect(mocks.clearUnreadActivity).toHaveBeenLastCalledWith({
        id: expect.any(String),
        postId: "post-1",
        throughActivityId: "quiet-activity",
      });
    },
  );
});
