import type { ActivityEntry } from "$lib/components/activity/types";
import { queries } from "@reintersect/zero";
import { beforeEach, expect, test, vi } from "vitest";
import { useActivityEntryPrefetch } from "./useActivityEntryPrefetch.svelte";

interface NamedQuery {
  query: { queryName: string };
  args: unknown;
}

const mocks = vi.hoisted(() => ({
  prefetches: [] as Array<() => { queries: unknown }>,
  pane: [] as Array<() => unknown>,
  chat: [] as Array<() => unknown>,
  dm: [] as Array<() => unknown>,
  agent: [] as Array<() => unknown>,
  activityPane: [] as Array<() => unknown>,
  post: [] as Array<() => unknown>,
}));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: (getOptions: () => { queries: unknown }) => {
    mocks.prefetches.push(getOptions);
    return {};
  },
}));
vi.mock("./useCirclePanePrefetch.svelte", () => ({
  useCirclePanePrefetch: (getOptions: () => unknown) => mocks.pane.push(getOptions),
}));
vi.mock("./useCircleChatPrefetch.svelte", () => ({
  useCircleChatViewPrefetch: (getOptions: () => unknown) => mocks.chat.push(getOptions),
}));
vi.mock("./useDmPrefetch.svelte", () => ({
  useDmPrefetch: (getOptions: () => unknown) => mocks.dm.push(getOptions),
}));
vi.mock("./useActivityPanePrefetch.svelte", () => ({
  useActivityPanePrefetch: (getOptions: () => unknown) => mocks.activityPane.push(getOptions),
}));
vi.mock("./usePostPrefetch.svelte", () => ({
  usePostPrefetch: (getOptions: () => unknown) => mocks.post.push(getOptions),
}));
vi.mock("./useAgentConversationPrefetch.svelte", () => ({
  useAgentConversationPrefetch: (getOptions: () => unknown) => mocks.agent.push(getOptions),
}));

const CIRCLE = { id: "team-1", name: "Product", emoji: "🌱", slug: "product", chat: true };

const entry = (overrides: Partial<ActivityEntry>): ActivityEntry => ({
  id: "item-1",
  subjectKind: "conversation",
  subjectId: "subject-1",
  reason: "mentioned",
  actor: null,
  agentKind: null,
  circle: CIRCLE,
  postId: null,
  refiledPostId: null,
  phase: null,
  title: null,
  titleByMachine: false,
  verb: null,
  target: null,
  unread: true,
  needsYou: false,
  requestVerbs: [],
  streamKey: null,
  summary: null,
  unavailable: false,
  deleted: false,
  snoozed: false,
  lastEventAt: 1,
  ...overrides,
});

const identity = (query: unknown) => {
  const { query: named, args } = query as NamedQuery;

  return `${named.queryName}:${JSON.stringify(args)}`;
};

const warmed = () =>
  mocks.prefetches.flatMap((getOptions) => {
    const { queries: query } = getOptions();

    return query === undefined ? [] : [identity(query)];
  });

const routed = () => ({
  pane: mocks.pane[0]?.(),
  chat: mocks.chat[0]?.(),
  dm: mocks.dm[0]?.(),
  agent: mocks.agent[0]?.(),
});

beforeEach(() => {
  mocks.prefetches.length = 0;
  mocks.activityPane.length = 0;
  mocks.pane.length = 0;
  mocks.chat.length = 0;
  mocks.dm.length = 0;
  mocks.agent.length = 0;
  mocks.post.length = 0;
});

test("opens a filed chat message in its conversation pane at that message", () => {
  useActivityEntryPrefetch(() => ({
    entry: entry({ subjectKind: "chatMessage", subjectId: "reply-9", postId: "post-3" }),
    ttl: "2m",
  }));

  expect(routed()).toEqual({
    pane: { target: { teamId: "team-1", postId: "post-3", replyId: "reply-9" }, ttl: "2m" },
    chat: { teamId: undefined, messageId: undefined, ttl: "2m" },
    dm: { personId: undefined, messageId: undefined, ttl: "2m" },
    agent: { id: undefined, ttl: "2m" },
  });
  expect(warmed()).toEqual([
    identity(queries.activity.row({ id: "item-1" })),
    identity(queries.circles.meMember({ teamSlug: "product" })),
    identity(queries.circles.thisCircle({ circleSlug: "product" })),
    identity(queries.connect.forCircle({ teamId: "team-1" })),
  ]);
});

test("lands an unfiled chat message in the circle chat", () => {
  useActivityEntryPrefetch(() => ({
    entry: entry({ subjectKind: "chatMessage", subjectId: "message-4" }),
    ttl: "2m",
  }));

  expect(routed().pane).toEqual({ target: undefined, ttl: "2m" });
  expect(routed().chat).toEqual({ teamId: "team-1", messageId: "message-4", ttl: "2m" });
});

test("opens a conversation at its target reply, or at the end without one", () => {
  useActivityEntryPrefetch(() => ({
    entry: entry({ postId: "post-3", target: "reply-2" }),
    ttl: "2m",
  }));
  useActivityEntryPrefetch(() => ({ entry: entry({ postId: "post-3" }), ttl: "2m" }));

  expect(mocks.pane.map((getOptions) => getOptions())).toEqual([
    { target: { teamId: "team-1", postId: "post-3", replyId: "reply-2" }, ttl: "2m" },
    { target: { teamId: "team-1", postId: "post-3", replyId: undefined }, ttl: "2m" },
  ]);
});

test("warms the post view at its target reply for a conversation in a circle without chat", () => {
  useActivityEntryPrefetch(() => ({
    entry: entry({ postId: "post-3", target: "reply-2", circle: { ...CIRCLE, chat: false } }),
    ttl: "2m",
  }));

  expect(routed().pane).toEqual({ target: undefined, ttl: "2m" });
  expect(mocks.post[0]?.()).toEqual({
    active: true,
    postId: "post-3",
    teamId: "team-1",
    replyId: "reply-2",
    includeAgentRuns: true,
    includeEntryData: true,
    ttl: "2m",
  });
  expect(warmed()).toEqual([
    identity(queries.activity.row({ id: "item-1" })),
    identity(queries.circles.meMember({ teamSlug: "product" })),
    identity(queries.circles.thisCircle({ circleSlug: "product" })),
    identity(queries.connect.forCircle({ teamId: "team-1" })),
  ]);
});

test("leaves the post view cold for a conversation in a chat circle", () => {
  useActivityEntryPrefetch(() => ({ entry: entry({ postId: "post-3" }), ttl: "2m" }));

  expect(mocks.post[0]?.()).toMatchObject({ active: false });
});

test("routes a DM at its message, an own promise and an agent chat", () => {
  useActivityEntryPrefetch(() => ({
    entry: entry({ subjectKind: "dm", subjectId: "member-2", circle: null, target: "message-1" }),
    ttl: "2m",
  }));
  useActivityEntryPrefetch(() => ({
    entry: entry({ subjectKind: "promise", subjectId: "promise-1", reason: "promiseDue" }),
    ttl: "2m",
  }));
  useActivityEntryPrefetch(() => ({
    entry: entry({ subjectKind: "agentChat", subjectId: "chat-1", circle: null }),
    ttl: "2m",
  }));

  expect(mocks.dm[0]?.()).toEqual({ personId: "member-2", messageId: "message-1", ttl: "2m" });
  expect(mocks.activityPane[1]?.()).toMatchObject({
    entry: { subjectKind: "promise", subjectId: "promise-1" },
    ttl: "2m",
  });
  expect(mocks.agent[2]?.()).toEqual({ id: "chat-1", ttl: "2m" });
});
