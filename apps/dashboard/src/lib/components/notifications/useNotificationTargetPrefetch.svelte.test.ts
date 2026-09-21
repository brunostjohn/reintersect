import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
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
  circleFeedQuery: vi.fn((args: { afterActivityId?: string; teamId: string }) => ({
    kind: "circleFeed",
    ...args,
  })),
  memberQuery: vi.fn((args: { teamSlug: string }) => ({ kind: "meMember", ...args })),
  thisCircleQuery: vi.fn((args: { circleSlug: string }) => ({ kind: "thisCircle", ...args })),
  watermarkQuery: vi.fn((args: { postId: string }) => ({ kind: "watermark", ...args })),
  dmConversationQuery: vi.fn((args: { fromMemberId: string }) => ({
    kind: "dmConversation",
    ...args,
  })),
  dmInitialQuery: vi.fn((args: { personId: string }) => ({ kind: "dmInitial", ...args })),
  dmMessagesQuery: vi.fn((args: { personId: string }) => ({ kind: "dmMessages", ...args })),
  eventByReplyIdQuery: vi.fn((args: { postId: string; teamId: string; replyId: string }) => ({
    kind: "eventByReplyId",
    ...args,
  })),
  eventsQuery: vi.fn((args: { postId: string; teamId: string }) => ({ kind: "events", ...args })),
  nextCircleRow: undefined as unknown,
  nextMemberRow: undefined as unknown,
  nextPostRow: undefined as unknown,
  nextSingleRow: undefined as unknown,
  pageQuery: vi.fn((args: { postId: string; teamId: string }) => ({ kind: "page", ...args })),
  personQuery: vi.fn((args: { memberId: string }) => ({ kind: "person", ...args })),
  postQuery: vi.fn((args: { postId: string }) => ({ kind: "post", ...args })),
  prefetchBaseline: vi.fn(() => "activity-entry"),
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
    circles: { meMember: mocks.memberQuery, thisCircle: mocks.thisCircleQuery },
    events: { conversationEventByReplyId: mocks.eventByReplyIdQuery },
    people: { conversation: mocks.dmConversationQuery, person: mocks.personQuery },
    posts: { isSubscribed: mocks.watermarkQuery, thisPost: mocks.postQuery },
  },
}));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: (getOptions: () => { queries: unknown }) => {
    mocks.prefetchOptions.push(getOptions);
    return {};
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (getQuery: () => { kind?: string } | undefined, options: unknown) => {
    mocks.materializeOptions(typeof options === "function" ? options() : options);
    return {
      get current() {
        const query = getQuery();
        if (query === undefined) return undefined;
        if (query.kind === "eventByReplyId") return mocks.nextSingleRow;
        if (query.kind === "meMember") return mocks.nextMemberRow;
        if (query.kind === "thisCircle") return mocks.nextCircleRow;
        return mocks.nextPostRow;
      },
    };
  },
}));

vi.mock("$lib/stores/circleActivityVisit.svelte", () => ({
  useCircleActivityVisitContext: () => ({ prefetchBaseline: mocks.prefetchBaseline }),
}));

vi.mock("$lib/stores/circleFeedPageSize", () => ({
  useCircleFeedPageSize: () => 25,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.prefetchOptions.length = 0;
  mocks.nextCircleRow = undefined;
  mocks.nextMemberRow = undefined;
  mocks.nextPostRow = undefined;
  mocks.nextSingleRow = undefined;
});

test("prefetches post details before the reply target's team is known", () => {
  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(
      () => "/circles/all-hands/conversation/post-1#reply-parent-1-subreply-child-1",
    );
    flushSync();
  });

  expect(mocks.prefetchOptions).toHaveLength(17);
  expect(mocks.materializeOptions).toHaveBeenCalledTimes(4);
  expect(mocks.materializeOptions.mock.calls.every(([options]) => options.ttl === "1m")).toBe(true);
  expect(mocks.prefetchOptions[0]?.()).toEqual({
    queries: { kind: "post", postId: "post-1" },
    ttl: "1m",
  });
  expect(mocks.prefetchOptions[1]?.()).toEqual({
    queries: { kind: "watermark", postId: "post-1" },
    ttl: "1m",
  });
  for (const slot of mocks.prefetchOptions.slice(2)) {
    expect(slot()).toEqual({ queries: undefined, ttl: "1m" });
  }

  dispose();
});

test("prefetches the person, conversation, and first messages page for dm targets", () => {
  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(() => "/people/member-9");
    flushSync();
  });

  expect(mocks.prefetchOptions[7]?.()).toEqual({
    queries: { kind: "person", memberId: "member-9" },
    ttl: "1m",
  });
  expect(mocks.prefetchOptions[8]?.()).toEqual({
    queries: { kind: "dmConversation", fromMemberId: "member-9" },
    ttl: "1m",
  });
  expect(mocks.prefetchOptions[9]?.()).toEqual({
    queries: { kind: "dmInitial", personId: "member-9" },
    ttl: "1m",
  });
  for (const slot of mocks.prefetchOptions.slice(0, 7)) {
    expect(slot()).toEqual({ queries: undefined, ttl: "1m" });
  }

  dispose();
});

test("prefetches events without opting notification targets into agent runs", () => {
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
    queries: undefined,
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
      replyId: "child-4",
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
  mocks.nextMemberRow = { lastSeenActivityId: "activity-persisted", teamId: "team-9" };

  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(() => "/circles/all-hands");
    flushSync();
  });

  expect(mocks.prefetchOptions[10]?.()).toEqual({
    queries: { kind: "thisCircle", circleSlug: "all-hands" },
    ttl: "1m",
  });
  expect(mocks.prefetchOptions[11]?.()).toEqual({
    queries: { kind: "meMember", teamSlug: "all-hands" },
    ttl: "1m",
  });
  expect(mocks.prefetchOptions[12]?.()).toEqual({
    queries: {
      afterActivityId: "activity-entry",
      kind: "circleFeed",
      limit: 25,
      teamId: "team-9",
    },
    ttl: "1m",
  });

  dispose();
});

test("prefetches the conversation, first events page, and queue for agent targets", () => {
  const dispose = $effect.root(() => {
    useNotificationTargetPrefetch(() => "/agents/conversation-6");
    flushSync();
  });

  expect(mocks.prefetchOptions[13]?.()).toEqual({
    queries: { kind: "agentConversation", id: "conversation-6" },
    ttl: "1m",
  });
  expect(mocks.prefetchOptions[14]?.()).toEqual({
    queries: { kind: "agentEvents", conversationId: "conversation-6" },
    ttl: "1m",
  });
  expect(mocks.prefetchOptions[15]?.()).toEqual({
    queries: { kind: "agentQueuedMessages", conversationId: "conversation-6" },
    ttl: "1m",
  });
  for (const slot of mocks.prefetchOptions.slice(0, 12)) {
    expect(slot()).toEqual({ queries: undefined, ttl: "1m" });
  }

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
