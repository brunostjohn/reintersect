import type { ActivityEntry } from "$lib/components/activity/types";
import { queries } from "@reintersect/zero";
import { flushSync } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  chatMessageAnchor,
  chatSourcePage,
  circleDecidedQuery,
  circleRecentQuery,
  dmMessageAnchor,
  dmSourcePage,
} from "$lib/components/activity/activityPaneQueries";
import { useActivityPanePrefetch } from "./useActivityPanePrefetch.svelte";

interface NamedQuery {
  query: { queryName: string };
  args: unknown;
}

const mocks = vi.hoisted(() => ({
  prefetches: [] as Array<() => { queries: unknown }>,
  rows: new Map<string, unknown>(),
  prefetchQuery: vi.fn(),
}));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: (getOptions: () => { queries: unknown }) => {
    mocks.prefetches.push(getOptions);
    return {};
  },
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (getQuery: () => unknown) => ({
    get current() {
      const query = getQuery();

      return query === undefined ? undefined : mocks.rows.get(identity(query));
    },
  }),
}));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "me", orgId: "org-1" }),
}));
vi.mock("@tanstack/svelte-query", () => ({
  useQueryClient: () => ({ prefetchQuery: mocks.prefetchQuery }),
}));
vi.mock("$lib/components/activity/activityPublishRequest", () => ({
  publishRequestQueryOptions: (orgId: string, requestId: string) => ({
    queryKey: ["activityPublishRequest", orgId, requestId],
  }),
}));
vi.mock("$lib/components/activity/activityPromise", () => ({
  activityPromiseOf: (row: { origin: unknown }) => ({ origin: row.origin }),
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

const roots: Array<() => void> = [];

const prefetch = (subject: ActivityEntry) =>
  roots.push($effect.root(() => useActivityPanePrefetch(() => ({ entry: subject, ttl: "2m" }))));

beforeEach(() => {
  mocks.prefetches.length = 0;
  mocks.rows.clear();
  mocks.prefetchQuery.mockClear();
});

afterEach(() => {
  for (const cleanup of roots.splice(0)) cleanup();
});

test("warms a circle's people and both conversation lists with the host's queries", () => {
  mocks.rows.set(identity(queries.circles.byId({ circleId: "team-1" })), { slug: "product" });

  prefetch(entry({ subjectKind: "circle", subjectId: "team-1" }));

  expect(warmed()).toEqual(
    expect.arrayContaining([
      identity(circleRecentQuery("team-1")),
      identity(circleDecidedQuery("team-1")),
    ]),
  );
  expect(warmed().some((query) => query.includes('"circleSlug":"product"'))).toBe(true);
});

test("warms the messages a move request asks about, read from the partner's thread", () => {
  mocks.rows.set(identity(queries.dmExtras.moveRequest({ id: "move-1" })), {
    id: "move-1",
    requesterMemberId: "me",
    partnerMemberId: "member-2",
    messageIds: ["m-1", "m-2"],
  });

  prefetch(entry({ subjectKind: "moveRequest", subjectId: "move-1", circle: null }));

  expect(warmed()).toContain(
    identity(queries.people.messagesByIds({ personId: "member-2", messageIds: ["m-1", "m-2"] })),
  );
});

test("warms the chat around a circle call once its stream entry resolves", () => {
  mocks.rows.set(identity(chatMessageAnchor("team-1", "call-1")), { id: "entry-9" });

  prefetch(entry({ subjectKind: "call", subjectId: "call-1" }));

  expect(warmed()).toEqual(
    expect.arrayContaining([
      identity(chatSourcePage("team-1", "backward", "entry-9")),
      identity(chatSourcePage("team-1", "forward", "entry-9")),
    ]),
  );
});

test("warms the DM messages around a promise's source message", () => {
  const origin = { kind: "dm", personId: "member-2", messageId: "m-4" };

  mocks.rows.set(identity(queries.dmExtras.promise({ id: "promise-1" })), {
    id: "promise-1",
    origin,
  });
  mocks.rows.set(identity(dmMessageAnchor("member-2", "m-4")), { id: "m-4", createdAt: 40 });

  prefetch(entry({ subjectKind: "promise", subjectId: "promise-1", reason: "promiseDue" }));

  const cursor = { id: "m-4", createdAt: 40 };

  expect(warmed()).toEqual(
    expect.arrayContaining([
      identity(dmSourcePage("member-2", "backward", cursor)),
      identity(dmSourcePage("member-2", "forward", cursor)),
    ]),
  );
});

test("prefetches a publish request through the host's query options", () => {
  prefetch(entry({ subjectKind: "appPublishRequest", subjectId: "request-1", circle: null }));
  flushSync();

  expect(mocks.prefetchQuery).toHaveBeenCalledWith(
    expect.objectContaining({ queryKey: ["activityPublishRequest", "org-1", "request-1"] }),
  );
});

test("warms nothing for a conversation, which its own pane prefetch covers", () => {
  prefetch(entry({ subjectKind: "conversation", postId: "post-1" }));

  expect(warmed()).toEqual([]);
  expect(mocks.prefetchQuery).not.toHaveBeenCalled();
});
