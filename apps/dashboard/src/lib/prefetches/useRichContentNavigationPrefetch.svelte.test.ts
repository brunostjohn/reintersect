import type { NavigationTarget } from "@reintersect/tiptap-svelte";
import {
  CIRCLE_CHAT_PAGE_SIZE,
  CIRCLE_CHAT_PANE_PAGE_SIZE,
  CONVERSATION_EVENTS_PAGE_SIZE,
  getAgentConversationOpenQueries,
  getCircleChatPaneEventsPageQuery,
  getCircleChatStreamPageQuery,
  getConversationEventPageQuery,
  getInitialCircleFeedQuery,
  getInitialDmMessagesQuery,
  queries,
} from "@reintersect/zero";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { permalinkIslandLimit } from "./permalinkIsland";
import { useRichContentNavigationPrefetch } from "./useRichContentNavigationPrefetch.svelte";

const { prefetch, preloadCode, row, flag, membership } = vi.hoisted(() => ({
  prefetch: vi.fn<(_: () => { queries: unknown }) => void>(),
  preloadCode: vi.fn(() => Promise.resolve()),
  row: { current: { id: "event-reply", sortPath: "a1" }, stale: false },
  flag: { flagValue: false as boolean | undefined },
  membership: {
    current: undefined as
      | { team: { id: string; kind: "chat" | "posts"; external: boolean } }
      | undefined,
  },
}));

vi.mock("@reintersect/zero-svelte", () => ({ usePrefetch: prefetch }));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (getQuery: () => { query: { queryName: string } } | undefined) => ({
    error: undefined,
    complete: true,
    get stale() {
      return row.stale;
    },
    get current() {
      return getQuery()?.query.queryName === "circleChat.membership"
        ? membership.current
        : row.current;
    },
  }),
}));
vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({
  useFeatureFlag: () => ({ flagValue: false }),
}));
vi.mock("$lib/hooks/useCircleChatFlag.svelte", () => ({ useCircleChatFlag: () => flag }));
vi.mock("$lib/stores/circleFeedPageSize", () => ({ useCircleFeedPageSize: () => 24 }));
vi.mock("$app/navigation", () => ({ preloadCode }));

interface QueryIdentitySource {
  query: { queryName: string };
  args: unknown;
}

const disposers: Array<() => void> = [];
const activeQueries = () =>
  prefetch.mock.calls.map(([options]) => options().queries).filter(Boolean);
const queryIdentity = (request: unknown) => {
  const { query, args } = request as QueryIdentitySource;

  return `${query.queryName}:${JSON.stringify(args)}`;
};
const render = () => {
  const state = $state<{ target: NavigationTarget | undefined }>({ target: undefined });
  disposers.push($effect.root(() => useRichContentNavigationPrefetch(() => state.target)));
  flushSync();
  return {
    setTarget: (target: NavigationTarget | undefined) => {
      state.target = target;
    },
  };
};

beforeEach(() => {
  prefetch.mockClear();
  preloadCode.mockClear();
  row.stale = false;
  flag.flagValue = false;
  membership.current = undefined;
});
afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
});

describe("navigation intent query contracts", () => {
  it("warms the same initial DM page used by the destination and releases on intent exit", async () => {
    const component = render();
    expect(activeQueries()).toEqual([]);
    component.setTarget({ kind: "person", id: "member-1", href: "/people/member-1" });
    flushSync();
    expect(activeQueries()).toEqual([
      queries.people.conversation({ fromMemberId: "member-1" }),
      getInitialDmMessagesQuery({ personId: "member-1" }),
    ]);
    await vi.waitFor(() => expect(preloadCode).toHaveBeenCalledWith("/people/member-1"));
    component.setTarget(undefined);
    flushSync();
    expect(activeQueries()).toEqual([]);
  });

  it("preloads a route pattern's code once per session, only for intent that outlives a task", async () => {
    const component = render();
    const first: NavigationTarget = {
      kind: "post",
      id: "post-8",
      teamId: "circle-1",
      href: "/circles/design/conversation/post-8",
    };
    const second: NavigationTarget = {
      ...first,
      id: "post-9",
      href: "/circles/design/conversation/post-9",
    };

    component.setTarget(first);
    flushSync();
    component.setTarget(undefined);
    flushSync();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(preloadCode).not.toHaveBeenCalled();

    component.setTarget(first);
    flushSync();
    await vi.waitFor(() => expect(preloadCode).toHaveBeenCalledWith(first.href));

    component.setTarget(second);
    flushSync();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(preloadCode).toHaveBeenCalledTimes(1);
  });

  it("uses the host's fixed circle page size", () => {
    const component = render();
    component.setTarget({
      kind: "circle",
      id: "circle-1",
      slug: "engineering",
      href: "/circles/engineering",
    });
    flushSync();
    expect(activeQueries()).toEqual([
      getInitialCircleFeedQuery({ teamId: "circle-1", limit: 24 }),
      queries.circles.findBySlug({ teamSlug: "engineering" }),
      queries.circles.meMember({ teamSlug: "engineering" }),
    ]);
  });

  it("warms exactly the queries the opened agent chat mounts on its first frame", () => {
    const component = render();
    component.setTarget({ kind: "agent", id: "agent-1", href: "/agents/agent-1" });
    flushSync();
    expect(activeQueries().map(queryIdentity)).toEqual(
      Object.values(getAgentConversationOpenQueries({ conversationId: "agent-1" }))
        .filter(Boolean)
        .map(queryIdentity),
    );
  });

  it("warms the exact reply window without also warming the initial page", () => {
    const component = render();
    component.setTarget({
      kind: "post",
      id: "post-1",
      teamId: "circle-1",
      replyId: "reply-1",
      href: "/circles/engineering/conversation/post-1#reply-reply-1",
    });
    flushSync();
    const scope = { postId: "post-1", teamId: "circle-1" };
    const window = {
      ...scope,
      start: { id: "event-reply", sortPath: "a1" },
      limit: Math.floor(CONVERSATION_EVENTS_PAGE_SIZE / 2),
    };
    expect(activeQueries()).toEqual([
      queries.posts.thisPost({ postId: "post-1" }),
      queries.events.conversationEventByRowKey({ ...scope, rowKey: "reply-1" }),
      getConversationEventPageQuery({ ...window, dir: "backward" }),
      getConversationEventPageQuery({ ...window, dir: "forward" }),
    ]);
  });

  it("warms a chat circle's stream instead of its legacy feed", () => {
    flag.flagValue = true;
    membership.current = { team: { id: "circle-1", kind: "chat", external: false } };
    const component = render();
    component.setTarget({
      kind: "circle",
      id: "circle-1",
      slug: "engineering",
      href: "/circles/engineering",
    });
    flushSync();
    expect(activeQueries().map(queryIdentity)).toEqual(
      [
        queries.circleChat.membership({ teamId: "circle-1" }),
        getCircleChatStreamPageQuery({
          teamId: "circle-1",
          dir: "backward",
          limit: CIRCLE_CHAT_PAGE_SIZE,
          start: null,
        }),
        queries.circleChat.recentCards({ teamId: "circle-1" }),
        queries.circles.findBySlug({ teamSlug: "engineering" }),
        queries.circles.meMember({ teamSlug: "engineering" }),
      ].map(queryIdentity),
    );
  });

  it("keeps a posts-only circle on its legacy feed with circle chat on", () => {
    flag.flagValue = true;
    membership.current = { team: { id: "circle-1", kind: "posts", external: false } };
    const component = render();
    component.setTarget({
      kind: "circle",
      id: "circle-1",
      slug: "engineering",
      href: "/circles/engineering",
    });
    flushSync();
    expect(activeQueries()).toEqual([
      getInitialCircleFeedQuery({ teamId: "circle-1", limit: 24 }),
      queries.circles.findBySlug({ teamSlug: "engineering" }),
      queries.circles.meMember({ teamSlug: "engineering" }),
    ]);
  });

  it("warms a chat circle's reply link as the pane landing over the stream", () => {
    flag.flagValue = true;
    membership.current = { team: { id: "circle-1", kind: "chat", external: false } };
    const component = render();
    component.setTarget({
      kind: "post",
      id: "post-1",
      teamId: "circle-1",
      replyId: "reply-1",
      href: "/circles/engineering/conversation/post-1#reply-reply-1",
    });
    flushSync();
    const scope = { teamId: "circle-1", postId: "post-1" };
    const island = {
      ...scope,
      limit: permalinkIslandLimit(CIRCLE_CHAT_PANE_PAGE_SIZE),
      start: { id: "event-reply", sortPath: "a1" },
    };
    expect(activeQueries().map(queryIdentity)).toEqual(
      [
        queries.posts.thisPost({ postId: "post-1" }),
        queries.circleChat.card(scope),
        queries.posts.thisPost({ postId: "post-1" }),
        queries.ai.conversationsForPost({ postId: "post-1", teamId: "circle-1" }),
        queries.stories.forConversation({ postId: "post-1" }),
        getCircleChatPaneEventsPageQuery({ ...island, dir: "backward" }),
        getCircleChatPaneEventsPageQuery({ ...island, dir: "forward" }),
        queries.circleChat.membership({ teamId: "circle-1" }),
        getCircleChatStreamPageQuery({
          teamId: "circle-1",
          dir: "backward",
          limit: CIRCLE_CHAT_PAGE_SIZE,
          start: null,
        }),
        queries.circleChat.recentCards({ teamId: "circle-1" }),
      ].map(queryIdentity),
    );
  });

  it("does not create a reply window from a stale target row", () => {
    row.stale = true;
    const component = render();
    component.setTarget({
      kind: "post",
      id: "post-2",
      teamId: "circle-1",
      replyId: "reply-2",
      href: "/target",
    });
    flushSync();
    expect(activeQueries()).toHaveLength(2);
  });
});
