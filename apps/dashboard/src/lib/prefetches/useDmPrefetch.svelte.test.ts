import { DM_MESSAGES_PAGE_SIZE, getDmMessagesPageQuery, queries } from "@reintersect/zero";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { upcomingWindow } from "$lib/components/calls/home/upcomingCalls";
import { reintersectClosedSince } from "$lib/components/dms/promises/promises";
import { useDmPrefetch } from "./useDmPrefetch.svelte";

interface NamedQuery {
  query: { queryName: string };
  args: unknown;
}

const NOW = new Date(2026, 9, 12, 14, 37).getTime();

const mocks = vi.hoisted(() => ({
  prefetches: [] as Array<() => { queries: unknown; ttl?: unknown }>,
  singles: [] as Array<() => unknown>,
  single: {
    stale: false,
    current: undefined as { id: string; createdAt: number } | undefined,
  },
  flag: { flagValue: true as boolean | undefined },
  context: { open: false },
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

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-me", userId: "user-me" }),
}));

vi.mock("$lib/hooks/useCircleChatFlag.svelte", () => ({ useCircleChatFlag: () => mocks.flag }));

vi.mock("$lib/components/dms/context/dmContextOpen.svelte", () => ({
  useDmContextOpen: () => mocks.context,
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

const firstPage = (personId: string) =>
  identity(
    getDmMessagesPageQuery({
      personId,
      limit: DM_MESSAGES_PAGE_SIZE,
      start: null,
      dir: "backward",
    }),
  );

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  mocks.prefetches.length = 0;
  mocks.singles.length = 0;
  mocks.single.current = undefined;
  mocks.flag.flagValue = true;
  mocks.context.open = false;
});

afterEach(() => {
  vi.useRealTimers();
});

test("warms the DM page, its first messages and the extras its rows price in", () => {
  useDmPrefetch(() => ({ personId: "member-2", ttl: "2m" }));

  expect(warmed()).toEqual([
    identity(queries.people.person({ memberId: "member-2" })),
    identity(queries.people.conversation({ fromMemberId: "member-2" })),
    firstPage("member-2"),
    identity(queries.dmExtras.moveRequests({ personId: "member-2" })),
    identity(queries.dmExtras.pairPromises({ personId: "member-2" })),
    identity(
      queries.dmExtras.pairPromisesClosedByReintersect({
        personId: "member-2",
        sinceMs: reintersectClosedSince(NOW),
      }),
    ),
    identity(queries.dmExtras.myFollowUps({})),
    identity(queries.dmExtras.pairState({ personId: "member-2" })),
  ]);
});

test("adds the context panel's reads only while the panel is open", () => {
  mocks.context.open = true;
  useDmPrefetch(() => ({ personId: "member-2", ttl: "2m" }));

  expect(warmed()).toEqual(
    expect.arrayContaining([
      identity(
        queries.dmContext.nextCall({
          partnerId: "member-2",
          nowMs: upcomingWindow(NOW).nowMs,
        }),
      ),
      identity(queries.dmContext.waitingConversations({ partnerId: "member-2" })),
      identity(queries.dmContext.jointDecisions({ partnerId: "member-2" })),
      identity(queries.dmContext.sharedAgentChats({ partnerId: "member-2" })),
      identity(queries.dmContext.sharedCircles({ partnerId: "member-2" })),
      identity(queries.dmExtras.pairMemories({ personId: "member-2" })),
      identity(queries.memberProfile.byMember({ memberId: "member-2" })),
    ]),
  );
});

test("skips the pair's Waiting state and panel for notes to self", () => {
  mocks.context.open = true;
  useDmPrefetch(() => ({ personId: "member-me", ttl: "2m" }));

  expect(warmed()).not.toContain(identity(queries.dmExtras.pairState({ personId: "member-me" })));
  expect(warmed().some((query) => query.startsWith("dmContext."))).toBe(false);
});

test("keeps to the plain DM reads while circle chat is off", () => {
  mocks.flag.flagValue = false;
  useDmPrefetch(() => ({ personId: "member-2", ttl: "2m" }));

  expect(warmed()).toEqual([
    identity(queries.people.person({ memberId: "member-2" })),
    identity(queries.people.conversation({ fromMemberId: "member-2" })),
    firstPage("member-2"),
    identity(queries.dmExtras.moveRequests({ personId: "member-2" })),
  ]);
});

test("lands on a message with the half-page windows around it instead of the newest page", () => {
  mocks.flag.flagValue = false;
  mocks.single.current = { id: "message-5", createdAt: 1000 };
  useDmPrefetch(() => ({ personId: "member-2", messageId: "message-5", ttl: "2m" }));

  expect(identity(mocks.singles[0]?.())).toBe(
    identity(queries.people.oneSingularMessage({ id: "message-5", personId: "member-2" })),
  );
  expect(warmed()).not.toContain(firstPage("member-2"));
  expect(warmed()).toEqual(
    expect.arrayContaining(
      (["backward", "forward"] as const).map((dir) =>
        identity(
          getDmMessagesPageQuery({
            personId: "member-2",
            limit: Math.ceil(DM_MESSAGES_PAGE_SIZE / 2),
            start: { id: "message-5", createdAt: 1000 },
            dir,
          }),
        ),
      ),
    ),
  );
});
