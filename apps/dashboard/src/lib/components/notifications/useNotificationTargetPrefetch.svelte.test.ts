import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { useNotificationTargetPrefetch } from "./useNotificationTargetPrefetch.svelte";

const mocks = vi.hoisted(() => ({
  postQuery: vi.fn((args: { postId: string }) => ({ kind: "post", ...args })),
  prefetchOptions: [] as Array<() => { queries: unknown }>,
  replyQuery: vi.fn((args: { id: string }) => ({ kind: "reply", ...args })),
}));

vi.mock("@reintersect/zero", () => ({
  queries: {
    posts: { thisPost: mocks.postQuery },
    replies: { replyById: mocks.replyQuery },
  },
}));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: (getOptions: () => { queries: unknown }) => {
    mocks.prefetchOptions.push(getOptions);
    return {};
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.prefetchOptions.length = 0;
});

test("prefetches the post and parent row from the notification redirect URL", () => {
  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(
      () => "/circles/all-hands/conversation/post-1#reply-parent-1-subreply-child-1",
    );
    flushSync();
  });

  expect(mocks.prefetchOptions).toHaveLength(2);
  expect(mocks.prefetchOptions[0]?.()).toEqual({
    queries: { kind: "post", postId: "post-1" },
  });
  expect(mocks.prefetchOptions[1]?.()).toEqual({
    queries: { id: "parent-1", kind: "reply" },
  });

  dispose();
});
