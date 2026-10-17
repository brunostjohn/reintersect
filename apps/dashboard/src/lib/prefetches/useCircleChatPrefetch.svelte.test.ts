import {
  APP_STREAM_LOG_PAGE_SIZE,
  CIRCLE_CHAT_PAGE_SIZE,
  CONVERSATIONS_PAGE_SIZE,
  getAppStreamLogPageQuery,
  getCircleChatStreamPageQuery,
  queries,
} from "@reintersect/zero";
import { beforeEach, expect, test, vi } from "vitest";
import {
  NEEDS_ME_COUNT_LIMIT,
  useCircleNeedsMe,
} from "$lib/components/circleChat/shell/needsMe.svelte";
import { useCircleThisWeek } from "$lib/components/circleChat/shell/thisWeek.svelte";
import { THIS_WEEK_COUNT_LIMIT } from "$lib/components/circleChat/shell/thisWeekCount";
import { useCircleChatPrefetch, useCircleChatStreamPrefetch } from "./useCircleChatPrefetch.svelte";

interface NamedQuery {
  query: { queryName: string };
  args: unknown;
}

const mocks = vi.hoisted(() => ({
  prefetches: [] as Array<() => { queries: unknown; ttl?: unknown }>,
  singles: [] as Array<() => unknown>,
  single: { stale: false, current: undefined as { id: string } | undefined },
}));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: (getOptions: () => { queries: unknown; ttl?: unknown }) => {
    mocks.prefetches.push(getOptions);
    return {};
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => unknown) => {
    mocks.singles.push(query);
    return mocks.single;
  },
}));

const identity = (query: unknown) => {
  const { query: named, args } = query as NamedQuery;

  return `${named.queryName}:${JSON.stringify(args)}`;
};

const warmed = () =>
  mocks.prefetches.flatMap((getOptions) => {
    const { queries: query } = getOptions();

    return query === undefined ? [] : [identity(query)];
  });

beforeEach(() => {
  mocks.prefetches.length = 0;
  mocks.singles.length = 0;
  mocks.single.current = undefined;
});

test("warms nothing until a circle is known", () => {
  useCircleChatPrefetch(() => ({ teamId: undefined, ttl: "2m" }));

  expect(warmed()).toEqual([]);
});

test("warms the shell and the chat view with the exact queries they open with", () => {
  useCircleChatPrefetch(() => ({ teamId: "team-1", ttl: "2m" }));

  expect(warmed()).toEqual(
    expect.arrayContaining([
      identity(queries.circleChat.membership({ teamId: "team-1" })),
      identity(queries.connect.forCircle({ teamId: "team-1" })),
      identity(
        queries.circleChat.conversations({
          teamId: "team-1",
          tab: "needsMe",
          dir: "backward",
          limit: NEEDS_ME_COUNT_LIMIT,
          start: null,
        }),
      ),
      identity(
        queries.circleChat.conversations({
          teamId: "team-1",
          tab: "all",
          dir: "backward",
          limit: THIS_WEEK_COUNT_LIMIT,
          start: null,
        }),
      ),
      identity(
        getCircleChatStreamPageQuery({
          teamId: "team-1",
          limit: CIRCLE_CHAT_PAGE_SIZE,
          start: null,
          dir: "backward",
          inclusive: undefined,
        }),
      ),
      identity(queries.circleChat.agreedNudges({ teamId: "team-1" })),
      identity(queries.dmExtras.circlePromises({ teamId: "team-1" })),
    ]),
  );
  expect(warmed()).not.toContain(identity(queries.circleChat.board({ teamId: "team-1" })));
});

test("warms the shell's Needs me and this-week counts under the identities they read", () => {
  useCircleNeedsMe(() => "team-1");
  useCircleThisWeek(() => "team-1");
  const counted = mocks.singles.map((query) => identity(query()));

  useCircleChatPrefetch(() => ({ teamId: "team-1", ttl: "2m" }));

  expect(counted).toHaveLength(2);
  expect(warmed()).toEqual(expect.arrayContaining(counted));
});

test("warms only the hovered view's own reads", () => {
  useCircleChatPrefetch(() => ({ teamId: "team-1", view: "board", ttl: "2m" }));

  expect(warmed()).toEqual(
    expect.arrayContaining([
      identity(queries.circleChat.board({ teamId: "team-1" })),
      identity(queries.circleChat.statuses({ teamId: "team-1" })),
    ]),
  );
  expect(warmed().some((query) => query.startsWith("circleChat.stream:"))).toBe(false);
  expect(warmed()).not.toContain(
    identity(
      queries.circleChat.conversations({
        teamId: "team-1",
        tab: "all",
        dir: "backward",
        limit: CONVERSATIONS_PAGE_SIZE,
        start: null,
      }),
    ),
  );
});

test("lands on a message with its entry and the half-page windows around it", () => {
  mocks.single.current = { id: "entry-7" };
  useCircleChatStreamPrefetch(() => ({ teamId: "team-1", messageId: "message-7", ttl: "2m" }));

  expect(identity(mocks.singles[0]?.())).toBe(
    identity(queries.circleChat.streamEntry({ teamId: "team-1", key: "message-7" })),
  );
  expect(warmed()).toEqual([
    identity(queries.circleChat.membership({ teamId: "team-1" })),
    identity(queries.circleChat.recentCards({ teamId: "team-1" })),
    identity(
      getCircleChatStreamPageQuery({
        teamId: "team-1",
        dir: "backward",
        limit: Math.ceil(CIRCLE_CHAT_PAGE_SIZE / 2),
        start: { id: "entry-7" },
      }),
    ),
    identity(
      getCircleChatStreamPageQuery({
        teamId: "team-1",
        dir: "forward",
        limit: Math.ceil(CIRCLE_CHAT_PAGE_SIZE / 2),
        start: { id: "entry-7" },
      }),
    ),
  ]);
});

test("carries a message landing through the shell prefetch instead of the newest page", () => {
  mocks.single.current = { id: "entry-7" };
  useCircleChatPrefetch(() => ({ teamId: "team-1", messageId: "message-7", ttl: "2m" }));

  const island = (dir: "backward" | "forward") =>
    identity(
      getCircleChatStreamPageQuery({
        teamId: "team-1",
        dir,
        limit: Math.ceil(CIRCLE_CHAT_PAGE_SIZE / 2),
        start: { id: "entry-7" },
      }),
    );

  expect(warmed()).toEqual(
    expect.arrayContaining([
      island("backward"),
      island("forward"),
      identity(queries.connect.forCircle({ teamId: "team-1" })),
    ]),
  );
  expect(warmed()).not.toContain(
    identity(
      getCircleChatStreamPageQuery({
        teamId: "team-1",
        dir: "backward",
        limit: CIRCLE_CHAT_PAGE_SIZE,
        start: null,
      }),
    ),
  );
});

test("warms the app streams view with its streams and the first log page its list opens with", () => {
  const live = { limit: APP_STREAM_LOG_PAGE_SIZE, start: null, dir: "backward" as const };
  const firstPage = getAppStreamLogPageQuery({
    teamId: "team-1",
    streamIds: undefined,
    search: undefined,
    dir: live.dir,
    limit: live.limit,
    start: live.start,
    inclusive: undefined,
  });

  useCircleChatPrefetch(() => ({ teamId: "team-1", view: "apps", ttl: "2m" }));

  expect(warmed()).toEqual(
    expect.arrayContaining([
      identity(queries.appStreams.forCircle({ teamId: "team-1" })),
      identity(firstPage),
      identity(queries.circleChat.recentCards({ teamId: "team-1" })),
    ]),
  );
});

test("warms the circle's recent cards beside its newest stream page, at the same TTL", () => {
  useCircleChatStreamPrefetch(() => ({ teamId: "team-1", ttl: "2m" }));

  const cards = mocks.prefetches
    .map((getOptions) => getOptions())
    .filter(({ queries: query }) => query !== undefined)
    .find(({ queries: query }) => identity(query).startsWith("circleChat.recentCards:"));

  expect(cards?.ttl).toBe("2m");
  expect(warmed()).toContain(
    identity(
      getCircleChatStreamPageQuery({
        teamId: "team-1",
        dir: "backward",
        limit: CIRCLE_CHAT_PAGE_SIZE,
        start: null,
      }),
    ),
  );
});

test("leaves the app stream log cold for every other view", () => {
  useCircleChatPrefetch(() => ({ teamId: "team-1", view: "table", ttl: "2m" }));

  expect(warmed().some((query) => query.startsWith("appStreams."))).toBe(false);
});
