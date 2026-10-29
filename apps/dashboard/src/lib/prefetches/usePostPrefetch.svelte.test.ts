import {
  CIRCLE_CHAT_PAGE_SIZE,
  CIRCLE_CHAT_PANE_PAGE_SIZE,
  getCircleChatPaneEventsPageQuery,
  getCircleChatStreamPageQuery,
  getInitialConversationEventPageQuery,
  queries,
} from "@reintersect/zero";
import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { usePostPrefetch, usePostPrefetchIntent } from "./usePostPrefetch.svelte";
import { PREFETCH_INTENT_REST_MS } from "./usePrefetchIntent.svelte";

interface NamedQuery {
  query: { queryName: string };
  args: unknown;
}

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  prefetch: vi.fn((_options: () => { queries: unknown; ttl: unknown }) => ({})),
  flag: { flagValue: false as boolean | undefined },
}));

vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({
  useFeatureFlag: () => ({ flagValue: false }),
}));

vi.mock("$lib/hooks/useCircleChatFlag.svelte", () => ({ useCircleChatFlag: () => mocks.flag }));
vi.mock("$lib/components/zero", () => ({ useZeroQuery: mocks.read }));
vi.mock("@reintersect/zero-svelte", () => ({ usePrefetch: mocks.prefetch }));

const identity = (query: unknown) => {
  const { query: named, args } = query as NamedQuery;

  return `${named.queryName}:${JSON.stringify(args)}`;
};

const warmed = () =>
  mocks.prefetch.mock.calls.flatMap(([getOptions]) => {
    const { queries: query } = getOptions();

    return query === undefined ? [] : [identity(query)];
  });

const readMembership = (membership: { complete: boolean; kind?: "chat" | "posts" }) =>
  mocks.read.mockImplementation((getQuery: () => unknown) => {
    const isMembership = () => {
      const query = getQuery();

      return query !== undefined && identity(query).startsWith("circleChat.membership:");
    };

    return {
      stale: false,
      error: undefined,
      get complete() {
        return isMembership() && membership.complete;
      },
      get current() {
        return isMembership() && membership.kind !== undefined
          ? { team: { id: "team-1", kind: membership.kind, external: false } }
          : undefined;
      },
    };
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.read.mockReset();
  mocks.flag.flagValue = false;
});

test("starts known-team queries together and releases them through reactive active state", () => {
  const state = $state({
    active: false,
    postId: "post-1",
    shortTtl: false,
    includeAgentRuns: true,
  });
  mocks.read.mockReturnValue({ current: undefined, stale: false });
  const dispose = $effect.root(() => {
    usePostPrefetch(() => ({
      active: state.active,
      postId: state.postId,
      teamId: "team-1",
      includeAgentRuns: state.includeAgentRuns,
      ttl: state.shortTtl ? "1m" : "2m",
    }));
  });
  const options = () => mocks.prefetch.mock.calls.map(([getOptions]) => getOptions());
  flushSync();
  expect(options().every((option) => option.queries === undefined)).toBe(true);

  state.active = true;
  flushSync();
  expect(mocks.read.mock.calls[0]?.[0]()).toBeUndefined();
  expect(options().slice(0, 2)).toEqual([
    { queries: queries.posts.thisPost({ postId: "post-1" }), ttl: "2m" },
    {
      queries: getInitialConversationEventPageQuery({ postId: "post-1", teamId: "team-1" }),
      ttl: "2m",
    },
  ]);
  expect(
    options()
      .slice(2, 5)
      .every((option) => option.queries === undefined),
  ).toBe(true);

  expect(options()[5]).toEqual({
    queries: queries.ai.conversationsForPost({ postId: "post-1", teamId: "team-1" }),
    ttl: "2m",
  });
  state.includeAgentRuns = false;
  flushSync();
  expect(options()[5]?.queries).toBeUndefined();
  expect(options()[1]?.queries).toEqual(
    getInitialConversationEventPageQuery({ postId: "post-1", teamId: "team-1" }),
  );
  state.includeAgentRuns = true;

  state.postId = "post-2";
  flushSync();
  expect(options()[1]?.queries).toEqual(
    getInitialConversationEventPageQuery({ postId: "post-2", teamId: "team-1" }),
  );
  state.active = false;
  flushSync();
  expect(options().every((option) => option.queries === undefined)).toBe(true);
  state.active = true;
  flushSync();
  expect(options()[0]?.queries).toEqual(queries.posts.thisPost({ postId: "post-2" }));
  state.shortTtl = true;
  flushSync();
  expect(options().every((option) => option.ttl === "1m")).toBe(true);
  expect(mocks.read.mock.calls.every(([, getOptions]) => getOptions().ttl === "1m")).toBe(true);
  dispose();
});

test("post intent preserves target updates, focus ownership, and opt-in coverage", () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const state = $state({ postId: "post-a" });
  const link = document.createElement("a");
  const move = new Event("pointermove");
  Object.defineProperties(move, {
    pointerType: { value: "mouse" },
    movementX: { value: 3 },
    movementY: { value: 0 },
  });
  mocks.read.mockReturnValue({ current: undefined, stale: false });
  const dispose = $effect.root(() => {
    const prefetch = usePostPrefetchIntent(() => ({
      postId: state.postId,
      teamId: "team-1",
      includeAgentRuns: true,
    }));
    const detach = prefetch.intent(link);
    $effect(() => detach);
  });
  const activeOptions = () =>
    mocks.prefetch.mock.calls
      .map(([get]) => get())
      .filter((options) => options.queries !== undefined);

  try {
    flushSync();
    expect(activeOptions()).toEqual([]);
    link.dispatchEvent(new Event("pointerenter"));
    link.dispatchEvent(move);
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
    flushSync();
    expect(activeOptions()).toHaveLength(7);
    expect(activeOptions().every(({ ttl }) => ttl === "2m")).toBe(true);

    state.postId = "post-b";
    flushSync();
    expect(activeOptions()[0]?.queries).toEqual(queries.posts.thisPost({ postId: "post-b" }));
    link.dispatchEvent(new FocusEvent("focusin"));
    link.dispatchEvent(new Event("pointerleave"));
    flushSync();
    expect(activeOptions()).toHaveLength(7);
    link.dispatchEvent(new FocusEvent("focusout"));
    flushSync();
    expect(activeOptions()).toEqual([]);
  } finally {
    dispose();
    vi.useRealTimers();
  }
});

test("warms a chat circle's post as the pane over the circle stream, never the legacy pages", () => {
  mocks.flag.flagValue = true;
  readMembership({ complete: true, kind: "chat" });
  const dispose = $effect.root(() => {
    usePostPrefetch(() => ({
      active: true,
      postId: "post-1",
      teamId: "team-1",
      includeAgentRuns: true,
      includeEntryData: true,
      ttl: "2m",
    }));
  });

  try {
    flushSync();
    expect(identity(mocks.read.mock.calls[1]?.[0]())).toBe(
      identity(queries.circleChat.membership({ teamId: "team-1" })),
    );
    expect(warmed()).toEqual([
      identity(queries.posts.thisPost({ postId: "post-1" })),
      identity(queries.circleChat.card({ teamId: "team-1", postId: "post-1" })),
      identity(queries.posts.thisPost({ postId: "post-1" })),
      identity(queries.ai.conversationsForPost({ postId: "post-1", teamId: "team-1" })),
      identity(queries.stories.forConversation({ postId: "post-1" })),
      identity(
        getCircleChatPaneEventsPageQuery({
          teamId: "team-1",
          postId: "post-1",
          dir: "backward",
          limit: CIRCLE_CHAT_PANE_PAGE_SIZE,
          start: null,
        }),
      ),
      identity(queries.circleChat.membership({ teamId: "team-1" })),
      identity(
        getCircleChatStreamPageQuery({
          teamId: "team-1",
          dir: "backward",
          limit: CIRCLE_CHAT_PAGE_SIZE,
          start: null,
        }),
      ),
      identity(queries.circleChat.recentCards({ teamId: "team-1" })),
    ]);
  } finally {
    dispose();
  }
});

test("keeps a posts-only circle on the legacy pages with circle chat on", () => {
  mocks.flag.flagValue = true;
  readMembership({ complete: true, kind: "posts" });
  const dispose = $effect.root(() => {
    usePostPrefetch(() => ({ active: true, postId: "post-1", teamId: "team-1", ttl: "2m" }));
  });

  try {
    flushSync();
    expect(warmed()).toEqual([
      identity(queries.posts.thisPost({ postId: "post-1" })),
      identity(getInitialConversationEventPageQuery({ postId: "post-1", teamId: "team-1" })),
    ]);
  } finally {
    dispose();
  }
});

test("warms only the post until the circle's surface settles", () => {
  const membership = $state({ complete: false, kind: undefined as "chat" | "posts" | undefined });
  mocks.flag.flagValue = true;
  readMembership(membership);
  const dispose = $effect.root(() => {
    usePostPrefetch(() => ({ active: true, postId: "post-1", teamId: "team-1", ttl: "2m" }));
  });

  try {
    flushSync();
    expect(warmed()).toEqual([identity(queries.posts.thisPost({ postId: "post-1" }))]);

    membership.complete = true;
    membership.kind = "chat";
    flushSync();
    expect(warmed()).toContain(
      identity(queries.circleChat.card({ teamId: "team-1", postId: "post-1" })),
    );
    expect(warmed()).not.toContain(
      identity(getInitialConversationEventPageQuery({ postId: "post-1", teamId: "team-1" })),
    );
  } finally {
    dispose();
  }
});

test("leaves the legacy pages in place when circle chat is off, without reading membership", () => {
  readMembership({ complete: true, kind: "chat" });
  const dispose = $effect.root(() => {
    usePostPrefetch(() => ({ active: true, postId: "post-1", teamId: "team-1", ttl: "2m" }));
  });

  try {
    flushSync();
    expect(mocks.read.mock.calls[1]?.[0]()).toBeUndefined();
    expect(warmed()).toEqual([
      identity(queries.posts.thisPost({ postId: "post-1" })),
      identity(getInitialConversationEventPageQuery({ postId: "post-1", teamId: "team-1" })),
    ]);
  } finally {
    dispose();
  }
});
