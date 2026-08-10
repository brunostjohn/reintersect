import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { useNotificationTargetPrefetch } from "./useNotificationTargetPrefetch.svelte";

const mocks = vi.hoisted(() => ({
  eventByReplyIdQuery: vi.fn((args: { postId: string; teamId: string; replyId: string }) => ({
    kind: "eventByReplyId",
    ...args,
  })),
  eventCursorsQuery: vi.fn((args: { postId: string; teamId: string }) => ({
    kind: "eventCursors",
    ...args,
  })),
  eventsQuery: vi.fn((args: { postId: string; teamId: string }) => ({ kind: "events", ...args })),
  nextPostRow: undefined as unknown,
  nextSingleRow: undefined as unknown,
  pageQuery: vi.fn((args: { postId: string; teamId: string }) => ({ kind: "page", ...args })),
  postQuery: vi.fn((args: { postId: string }) => ({ kind: "post", ...args })),
  prefetchOptions: [] as Array<() => { queries: unknown }>,
}));

vi.mock("@reintersect/zero", () => ({
  CONVERSATION_EVENTS_PAGE_SIZE: 50,
  getConversationEventPageQuery: mocks.pageQuery,
  getInitialConversationEventCursorQuery: mocks.eventCursorsQuery,
  getInitialConversationEventPageQuery: mocks.eventsQuery,
  queries: {
    events: { conversationEventByReplyId: mocks.eventByReplyIdQuery },
    posts: { thisPost: mocks.postQuery },
  },
}));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: (getOptions: () => { queries: unknown }) => {
    mocks.prefetchOptions.push(getOptions);
    return {};
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (getQuery: () => { kind?: string } | undefined) => ({
    get current() {
      const query = getQuery();
      if (query === undefined) return undefined;
      return query.kind === "eventByReplyId" ? mocks.nextSingleRow : mocks.nextPostRow;
    },
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.prefetchOptions.length = 0;
  mocks.nextPostRow = undefined;
  mocks.nextSingleRow = undefined;
});

test("prefetches the post and parent row from the notification redirect URL", () => {
  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(
      () => "/circles/all-hands/conversation/post-1#reply-parent-1-subreply-child-1",
    );
    flushSync();
  });

  expect(mocks.prefetchOptions).toHaveLength(6);
  expect(mocks.prefetchOptions[0]?.()).toEqual({
    queries: { kind: "post", postId: "post-1" },
    ttl: "1m",
  });
  for (const slot of mocks.prefetchOptions.slice(1)) {
    expect(slot()).toEqual({ queries: undefined, ttl: "1m" });
  }

  dispose();
});

test("prefetches the first events page once the post row resolves its teamId", () => {
  mocks.nextPostRow = { teamId: "team-1" };

  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(
      () => "/circles/all-hands/conversation/post-3#reply-parent-3-subreply-child-3",
    );
    flushSync();
  });

  expect(mocks.prefetchOptions[1]?.()).toEqual({
    queries: { kind: "events", postId: "post-3", teamId: "team-1" },
    ttl: "1m",
  });
  expect(mocks.prefetchOptions[2]?.()).toEqual({
    queries: { kind: "eventCursors", postId: "post-3", teamId: "team-1" },
    ttl: "1m",
  });

  dispose();
});

test("prefetches the permalink single and its window halves for reply targets", () => {
  mocks.nextPostRow = { teamId: "team-4" };
  mocks.nextSingleRow = { id: "event-4", sortPath: "sort-4" };

  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(
      () => "/circles/all-hands/conversation/post-4#reply-parent-4-subreply-child-4",
    );
    flushSync();
  });

  expect(mocks.prefetchOptions[3]?.()).toEqual({
    queries: {
      kind: "eventByReplyId",
      postId: "post-4",
      teamId: "team-4",
      replyId: "parent-4",
    },
    ttl: "1m",
  });
  expect(mocks.prefetchOptions[4]?.()).toEqual({
    queries: {
      kind: "page",
      postId: "post-4",
      teamId: "team-4",
      start: { id: "event-4", sortPath: "sort-4" },
      dir: "backward",
      limit: 26,
    },
    ttl: "1m",
  });
  expect(mocks.prefetchOptions[5]?.()).toEqual({
    queries: {
      kind: "page",
      postId: "post-4",
      teamId: "team-4",
      start: { id: "event-4", sortPath: "sort-4" },
      dir: "forward",
      limit: 25,
    },
    ttl: "1m",
  });

  dispose();
});

test("skips the permalink prefetches for post targets without a reply hash", () => {
  mocks.nextPostRow = { teamId: "team-5" };
  mocks.nextSingleRow = { id: "event-5", sortPath: "sort-5" };

  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(() => "/circles/all-hands/conversation/post-5");
    flushSync();
  });

  for (const slot of mocks.prefetchOptions.slice(3)) {
    expect(slot()).toEqual({ queries: undefined, ttl: "1m" });
  }

  dispose();
});

test("arms each redirect URL only once per session", () => {
  const url = "/circles/all-hands/conversation/post-2#reply-parent-2-subreply-child-2";
  const first = $effect.root(() => {
    useNotificationTargetPrefetch(() => url);
    flushSync();
  });
  expect(mocks.prefetchOptions[0]?.()).toEqual({
    queries: { kind: "post", postId: "post-2" },
    ttl: "1m",
  });
  first();

  mocks.prefetchOptions.length = 0;
  const second = $effect.root(() => {
    useNotificationTargetPrefetch(() => url);
    flushSync();
  });
  expect(mocks.prefetchOptions[0]?.()).toEqual({ queries: undefined, ttl: "1m" });
  second();
});
