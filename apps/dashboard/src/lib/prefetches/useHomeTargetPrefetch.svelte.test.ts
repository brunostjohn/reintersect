import type { HomeTarget } from "$lib/components/home/homeLines";
import { getInitialActivityNeedsYouQuery, queries } from "@reintersect/zero";
import { beforeEach, expect, test, vi } from "vitest";
import { useHomeTargetPrefetch } from "./useHomeTargetPrefetch.svelte";

interface NamedQuery {
  query: { queryName: string };
  args: unknown;
}

const mocks = vi.hoisted(() => ({
  prefetches: [] as Array<() => { queries: unknown }>,
  singles: [] as Array<() => unknown>,
  subject: { stale: false, current: undefined as { id: string } | undefined },
  entry: [] as Array<() => unknown>,
  post: [] as Array<() => unknown>,
  chat: [] as Array<() => unknown>,
  agent: [] as Array<() => unknown>,
}));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: (getOptions: () => { queries: unknown }) => {
    mocks.prefetches.push(getOptions);
    return {};
  },
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => unknown) => {
    mocks.singles.push(query);
    return mocks.subject;
  },
}));
vi.mock("$lib/components/activity/activityEntry", () => ({
  activityEntryOf: ({ id }: { id: string }) => ({ entryOf: id }),
}));
vi.mock("./useActivityEntryPrefetch.svelte", () => ({
  useActivityEntryPrefetch: (getOptions: () => unknown) => mocks.entry.push(getOptions),
}));
vi.mock("./usePostPrefetch.svelte", () => ({
  usePostPrefetch: (getOptions: () => unknown) => mocks.post.push(getOptions),
}));
vi.mock("./useCircleChatPrefetch.svelte", () => ({
  useCircleChatPrefetch: (getOptions: () => unknown) => mocks.chat.push(getOptions),
}));
vi.mock("./useAgentConversationPrefetch.svelte", () => ({
  useAgentConversationPrefetch: (getOptions: () => unknown) => mocks.agent.push(getOptions),
}));

const identity = (query: unknown) => {
  const { query: named, args } = query as NamedQuery;

  return `${named.queryName}:${JSON.stringify(args)}`;
};

const queried = () =>
  mocks.singles.flatMap((query) => {
    const value = query();

    return value === undefined ? [] : [identity(value)];
  });

const warmed = () =>
  mocks.prefetches.flatMap((getOptions) => {
    const { queries: query } = getOptions();

    return query === undefined ? [] : [identity(query)];
  });

const routed = () => ({
  entry: mocks.entry[0]?.(),
  post: mocks.post[0]?.(),
  chat: mocks.chat[0]?.(),
  agent: mocks.agent[0]?.(),
});

const prefetch = (target: HomeTarget) => useHomeTargetPrefetch(() => ({ target, ttl: "2m" }));

beforeEach(() => {
  mocks.prefetches.length = 0;
  mocks.singles.length = 0;
  mocks.entry.length = 0;
  mocks.post.length = 0;
  mocks.chat.length = 0;
  mocks.agent.length = 0;
  mocks.subject.stale = false;
  mocks.subject.current = undefined;
});

test("opens a conversation the way a post link does, at its reply", () => {
  prefetch({ kind: "conversation", teamId: "team-1", postId: "post-1", replyId: "reply-1" });

  expect(routed()).toEqual({
    entry: { entry: undefined, ttl: "2m" },
    post: {
      active: true,
      postId: "post-1",
      teamId: "team-1",
      replyId: "reply-1",
      ttl: "2m",
    },
    chat: { teamId: undefined, messageId: undefined, ttl: "2m" },
    agent: { id: undefined, ttl: "2m" },
  });
  expect(queried()).toEqual([]);
  expect(warmed()).toEqual([]);
});

test("lands a chat message in its circle chat", () => {
  prefetch({ kind: "chatMessage", teamId: "team-1", messageId: "message-1" });

  expect(routed().chat).toEqual({ teamId: "team-1", messageId: "message-1", ttl: "2m" });
  expect(routed().post).toMatchObject({ active: false, postId: undefined });
});

test("warms the agent chat", () => {
  prefetch({ kind: "agent", conversationId: "chat-1" });

  expect(routed().agent).toEqual({ id: "chat-1", ttl: "2m" });
});

test("warms Activity's first page and its subject lookup for a brief line", () => {
  prefetch({ kind: "activity", subjectKey: "conversation:post-1" });

  expect(queried()).toEqual([
    identity(queries.activity.bySubject({ subjectKey: "conversation:post-1" })),
  ]);
  expect(warmed()).toEqual([identity(getInitialActivityNeedsYouQuery())]);
  expect(routed().entry).toEqual({ entry: undefined, ttl: "2m" });
});

test("warms the subject's detail once its Activity item is known", () => {
  mocks.subject.current = { id: "item-1" };
  prefetch({ kind: "activity", subjectKey: "conversation:post-1" });

  expect(routed().entry).toEqual({ entry: { entryOf: "item-1" }, ttl: "2m" });
});
