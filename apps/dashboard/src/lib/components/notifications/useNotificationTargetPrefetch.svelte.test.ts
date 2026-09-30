import { cleanup, render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import NotificationTargetPrefetch from "./NotificationTargetPrefetch.svelte";
import { useNotificationTargetPrefetch } from "./useNotificationTargetPrefetch.svelte";

const mocks = vi.hoisted(() => ({
  agentRunsQuery: vi.fn((args: { postId: string; teamId: string }) => ({
    kind: "agentRuns",
    ...args,
  })),
  agentConversationQuery: vi.fn((args: { id: string }) => ({ kind: "agentConversation", ...args })),
  agentEventsQuery: vi.fn((args: { conversationId: string }) => ({
    kind: "agentEvents",
    ...args,
  })),
  agentQueuedMessagesQuery: vi.fn((args: { conversationId: string }) => ({
    kind: "agentQueuedMessages",
    ...args,
  })),
  circleFeedQuery: vi.fn((args: { teamId: string }) => ({
    kind: "circleFeed",
    ...args,
  })),
  thisCircleQuery: vi.fn((args: { circleSlug: string }) => ({ kind: "thisCircle", ...args })),
  watermarkQuery: vi.fn((args: { postId: string }) => ({ kind: "watermark", ...args })),
  dmConversationQuery: vi.fn((args: { fromMemberId: string }) => ({
    kind: "dmConversation",
    ...args,
  })),
  dmInitialQuery: vi.fn((args: { personId: string }) => ({ kind: "dmInitial", ...args })),
  dmMessagesQuery: vi.fn((args: { personId: string }) => ({ kind: "dmMessages", ...args })),
  eventByRowKeyQuery: vi.fn((args: { postId: string; teamId: string; rowKey: string }) => ({
    kind: "eventByRowKey",
    ...args,
  })),
  eventsQuery: vi.fn((args: { postId: string; teamId: string }) => ({ kind: "events", ...args })),
  nextCircleRow: undefined as unknown,
  nextCircleStale: false,
  nextPostRow: undefined as unknown,
  nextSingleRow: undefined as unknown,
  getPostRow: undefined as ((postId: string | undefined) => unknown) | undefined,
  getSingleRow: undefined as (() => unknown) | undefined,
  pageQuery: vi.fn((args: { postId: string; teamId: string }) => ({ kind: "page", ...args })),
  personQuery: vi.fn((args: { memberId: string }) => ({ kind: "person", ...args })),
  postQuery: vi.fn((args: { postId: string }) => ({ kind: "post", ...args })),
  circleEntry: vi.fn(),
  appEntry: vi.fn(),
  materializeOptions: vi.fn(),
  prefetchOptions: [] as Array<() => { queries: unknown }>,
}));

vi.mock("@reintersect/zero", () => ({
  CONVERSATION_EVENTS_PAGE_SIZE: 50,
  getConversationEventPageQuery: mocks.pageQuery,
  getDmMessagesPageQuery: mocks.dmMessagesQuery,
  getInitialAgentConversationEventPageQuery: mocks.agentEventsQuery,
  getInitialCircleFeedQuery: mocks.circleFeedQuery,
  getInitialConversationEventPageQuery: mocks.eventsQuery,
  getInitialDmMessagesQuery: mocks.dmInitialQuery,
  queries: {
    ai: {
      conversation: mocks.agentConversationQuery,
      conversationsForPost: mocks.agentRunsQuery,
      queuedMessages: mocks.agentQueuedMessagesQuery,
    },
    circles: { thisCircle: mocks.thisCircleQuery },
    events: { conversationEventByRowKey: mocks.eventByRowKeyQuery },
    people: { conversation: mocks.dmConversationQuery, person: mocks.personQuery },
    posts: { isSubscribed: mocks.watermarkQuery, thisPost: mocks.postQuery },
  },
}));

vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({
  useFeatureFlag: () => ({ flagValue: false }),
}));
vi.mock("$lib/prefetches/useCircleEntryPrefetch.svelte", () => ({
  useCircleEntryPrefetch: mocks.circleEntry,
}));
vi.mock("$lib/prefetches/useAppConversationPrefetch.svelte", () => ({
  useAppConversationPrefetch: mocks.appEntry,
}));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: (getOptions: () => { queries: unknown }) => {
    mocks.prefetchOptions.push(getOptions);
    return {};
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (
    getQuery: () => { kind?: string; postId?: string } | undefined,
    options: unknown,
  ) => {
    mocks.materializeOptions(typeof options === "function" ? options() : options);
    return {
      get stale() {
        return getQuery()?.kind === "thisCircle" && mocks.nextCircleStale;
      },
      get current() {
        const query = getQuery();
        if (query === undefined) return undefined;
        if (query.kind === "eventByRowKey") return mocks.getSingleRow?.() ?? mocks.nextSingleRow;
        if (query.kind === "thisCircle") return mocks.nextCircleRow;
        return mocks.getPostRow?.(query.postId) ?? mocks.nextPostRow;
      },
    };
  },
}));

vi.mock("$lib/stores/circleFeedPageSize", () => ({
  useCircleFeedPageSize: () => 25,
}));

const activePrefetches = () =>
  new Set(
    mocks.prefetchOptions
      .map((getOptions) => getOptions())
      .filter(({ queries }) => queries !== undefined),
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.prefetchOptions.length = 0;
  mocks.nextCircleRow = undefined;
  mocks.nextCircleStale = false;
  mocks.nextPostRow = undefined;
  mocks.nextSingleRow = undefined;
  mocks.getPostRow = undefined;
  mocks.getSingleRow = undefined;
});

afterEach(cleanup);

test("an earlier target finishes its dependent reply preloads after another target mounts", () => {
  const loaded = $state({ post: false, reply: false });
  mocks.getPostRow = (postId) =>
    postId === "post-1" && loaded.post ? { teamId: "team-1" } : undefined;
  mocks.getSingleRow = () => (loaded.reply ? { id: "reply-1", sortPath: "sort-1" } : undefined);

  render(NotificationTargetPrefetch, {
    redirectUrl: "/circles/general/conversation/post-1#reply-reply-1",
    onExpire: vi.fn(),
  });
  flushSync();
  render(NotificationTargetPrefetch, {
    redirectUrl: "/circles/general/conversation/post-2",
    onExpire: vi.fn(),
  });
  flushSync();

  expect([...activePrefetches()]).not.toEqual(
    expect.arrayContaining([
      expect.objectContaining({ queries: expect.objectContaining({ kind: "page" }) }),
    ]),
  );

  loaded.post = true;
  flushSync();
  expect([...activePrefetches()]).toContainEqual({
    queries: { kind: "eventByRowKey", postId: "post-1", teamId: "team-1", rowKey: "reply-1" },
    ttl: "1m",
  });

  loaded.reply = true;
  flushSync();
  for (const dir of ["backward", "forward"]) {
    expect([...activePrefetches()]).toContainEqual({
      queries: {
        kind: "page",
        postId: "post-1",
        teamId: "team-1",
        start: { id: "reply-1", sortPath: "sort-1" },
        dir,
        limit: 25,
      },
      ttl: "1m",
    });
  }
  expect([...activePrefetches()]).toContainEqual({
    queries: { kind: "post", postId: "post-2" },
    ttl: "1m",
  });
});

test("prefetches post details before the reply target's team is known", () => {
  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(
      () => "/circles/all-hands/conversation/post-1#reply-parent-1-subreply-child-1",
    );
    flushSync();
  });

  expect(mocks.materializeOptions).toHaveBeenCalledTimes(3);
  expect(mocks.materializeOptions.mock.calls.every(([options]) => options.ttl === "1m")).toBe(true);
  expect(activePrefetches()).toEqual(
    new Set([
      { queries: { kind: "post", postId: "post-1" }, ttl: "1m" },
      { queries: { kind: "watermark", postId: "post-1" }, ttl: "1m" },
    ]),
  );

  dispose();
});

test("prefetches the person, conversation, and first messages page for dm targets", () => {
  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(() => "/people/member-9");
    flushSync();
  });

  expect(mocks.prefetchOptions[12]?.()).toEqual({
    queries: { kind: "person", memberId: "member-9" },
    ttl: "1m",
  });
  expect(mocks.prefetchOptions[13]?.()).toEqual({
    queries: { kind: "dmConversation", fromMemberId: "member-9" },
    ttl: "1m",
  });
  expect(mocks.prefetchOptions[14]?.()).toEqual({
    queries: { kind: "dmInitial", personId: "member-9" },
    ttl: "1m",
  });
  for (const slot of mocks.prefetchOptions.slice(0, 7)) {
    expect(slot()).toEqual({ queries: undefined, ttl: "1m" });
  }

  dispose();
});

test("prefetches events and agent runs for notification targets", () => {
  mocks.nextPostRow = { teamId: "team-1" };

  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(
      () => "/circles/all-hands/conversation/post-3#reply-parent-3-subreply-child-3",
    );
    flushSync();
  });

  expect(mocks.prefetchOptions[2]?.()).toEqual({
    queries: { kind: "events", postId: "post-3", teamId: "team-1" },
    ttl: "1m",
  });
  expect(mocks.prefetchOptions[6]?.()).toEqual({
    queries: { kind: "agentRuns", postId: "post-3", teamId: "team-1" },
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
      kind: "eventByRowKey",
      postId: "post-4",
      teamId: "team-4",
      rowKey: "child-4",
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
      limit: 25,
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

  for (const slot of mocks.prefetchOptions.slice(3, 6)) {
    expect(slot()).toEqual({ queries: undefined, ttl: "1m" });
  }

  dispose();
});

test("prefetches the circle and its feed for circle targets", () => {
  mocks.nextCircleRow = { id: "team-9" };

  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(() => "/circles/all-hands");
    flushSync();
  });

  expect(activePrefetches()).toEqual(
    new Set([
      { queries: { kind: "thisCircle", circleSlug: "all-hands" }, ttl: "1m" },
      {
        queries: {
          kind: "circleFeed",
          limit: 25,
          teamId: "team-9",
        },
        ttl: "1m",
      },
    ]),
  );

  expect(mocks.circleEntry.mock.calls[0]?.[0]()).toEqual({
    target: { circleSlug: "all-hands", teamId: "team-9" },
    ttl: "1m",
  });

  dispose();
});

test.each(["/circles/next", "/circles/next/app-streams"])(
  "does not preload a previous circle from stale metadata for %s",
  (redirectUrl) => {
    mocks.nextCircleRow = { id: "previous-team" };
    mocks.nextCircleStale = true;
    const dispose = $effect.root(() => {
      useNotificationTargetPrefetch(() => redirectUrl);
    });
    flushSync();
    expect(activePrefetches()).toEqual(
      new Set([{ queries: { kind: "thisCircle", circleSlug: "next" }, ttl: "1m" }]),
    );
    expect(mocks.circleEntry.mock.calls[0]?.[0]().target).toBeUndefined();
    expect(mocks.appEntry.mock.calls[0]?.[0]().target).toBeUndefined();
    dispose();
  },
);

test("prefetches the circle and resolved stream scope for circle apps targets", () => {
  mocks.nextCircleRow = { id: "team-9" };

  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(() => "/circles/all-hands/app-streams?stream=stream-1");
    flushSync();
  });

  expect(activePrefetches()).toEqual(
    new Set([{ queries: { kind: "thisCircle", circleSlug: "all-hands" }, ttl: "1m" }]),
  );
  expect(mocks.appEntry.mock.calls[0]?.[0]()).toEqual({
    target: { teamId: "team-9", streamId: "stream-1", showAll: false },
    ttl: "1m",
  });

  dispose();
});

test("prefetches the conversation, first events page, and queue for agent targets", () => {
  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(() => "/agents/conversation-6");
    flushSync();
  });

  expect(activePrefetches()).toEqual(
    new Set([
      { queries: { kind: "agentConversation", id: "conversation-6" }, ttl: "1m" },
      {
        queries: { kind: "agentEvents", conversationId: "conversation-6" },
        ttl: "1m",
      },
      {
        queries: { kind: "agentQueuedMessages", conversationId: "conversation-6" },
        ttl: "1m",
      },
    ]),
  );

  dispose();
});

test("registers no agent queries for the agent conversation list", () => {
  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(() => "/agents/all");
    flushSync();
  });

  for (const slot of mocks.prefetchOptions) {
    expect(slot()).toEqual({ queries: undefined, ttl: "1m" });
  }

  dispose();
});

test("rearms a destination when its notification remounts", () => {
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
  expect(mocks.prefetchOptions[0]?.()).toEqual({
    queries: { kind: "post", postId: "post-2" },
    ttl: "1m",
  });
  second();
});

test("releases every preload on row downgrade and rearms on upgrade", () => {
  const state = $state({ active: true });
  mocks.nextPostRow = { teamId: "team-rearm" };
  mocks.nextSingleRow = { id: "event-rearm", sortPath: "sort-rearm" };
  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(() =>
      state.active ? "/circles/all-hands/conversation/post-rearm#reply-rearm" : undefined,
    );
  });
  flushSync();
  expect(mocks.prefetchOptions[2]?.().queries).toBeDefined();

  state.active = false;
  flushSync();
  expect(mocks.prefetchOptions.every((getOptions) => getOptions().queries === undefined)).toBe(
    true,
  );

  state.active = true;
  flushSync();
  expect(mocks.prefetchOptions[2]?.().queries).toEqual({
    kind: "events",
    postId: "post-rearm",
    teamId: "team-rearm",
  });
  dispose();
});
