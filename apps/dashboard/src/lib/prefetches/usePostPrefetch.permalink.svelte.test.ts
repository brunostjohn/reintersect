import {
  CIRCLE_CHAT_PANE_PAGE_SIZE,
  getCircleChatPaneEventsPageQuery,
  getConversationEventPageQuery,
  getInitialConversationEventPageQuery,
  queries as registeredQueries,
} from "@reintersect/zero";
import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { permalinkIslandLimit } from "./permalinkIsland";
import { usePostPrefetch } from "./usePostPrefetch.svelte";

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

const queryName = (query: unknown) =>
  query === undefined ? undefined : (query as NamedQuery).query.queryName;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.read.mockReset();
  mocks.flag.flagValue = false;
});

test("matches the destination query identities and warms windows from a cached target", () => {
  const state = $state({
    active: true,
    stale: false,
    replyId: "reply-1" as string | undefined,
    row: undefined as { id: string; sortPath: string } | undefined,
  });
  mocks.read.mockReturnValue({
    get current() {
      return state.row;
    },
    get stale() {
      return state.stale;
    },
  });
  const dispose = $effect.root(() => {
    usePostPrefetch(() => ({
      active: state.active,
      replyId: state.replyId,
      teamId: "team-1",
      postId: "post-1",
      ttl: "2m",
    }));
  });
  flushSync();

  const options = () => mocks.prefetch.mock.calls.map(([getOptions]) => getOptions());
  expect(options()[1]?.queries).toBeUndefined();
  const single = registeredQueries.events.conversationEventByRowKey({
    postId: "post-1",
    teamId: "team-1",
    rowKey: "reply-1",
  });
  expect(JSON.stringify(options()[2]?.queries)).toBe(JSON.stringify(single));
  expect(options()[2]?.queries).toHaveProperty(
    "query.queryName",
    "events.conversationEventByRowKey",
  );
  expect(mocks.read.mock.calls[2]?.[0]()).toEqual(single);
  expect(
    options()
      .slice(3, 5)
      .every(({ queries }) => queries === undefined),
  ).toBe(true);

  state.row = { id: "event-1", sortPath: "sort-1" };
  flushSync();
  const destinationWindows = [
    getConversationEventPageQuery({
      limit: 25,
      start: state.row,
      dir: "backward",
      postId: "post-1",
      teamId: "team-1",
    }),
    getConversationEventPageQuery({
      limit: 25,
      start: state.row,
      dir: "forward",
      postId: "post-1",
      teamId: "team-1",
    }),
  ];
  expect(
    options()
      .slice(3, 5)
      .map(({ queries }) => JSON.stringify(queries)),
  ).toEqual(destinationWindows.map((query) => JSON.stringify(query)));
  expect(options().every(({ ttl }) => ttl === "2m")).toBe(true);

  state.stale = true;
  flushSync();
  expect(
    options()
      .slice(3, 5)
      .every(({ queries }) => queries === undefined),
  ).toBe(true);
  state.stale = false;
  state.active = false;
  flushSync();
  expect(options().every(({ queries }) => queries === undefined)).toBe(true);
  state.active = true;
  flushSync();
  expect([0, 2, 3, 4].every((index) => options()[index]?.queries !== undefined)).toBe(true);
  expect(options()[1]?.queries).toBeUndefined();
  expect(options()[5]?.queries).toBeUndefined();

  state.replyId = undefined;
  flushSync();
  expect(options()[1]?.queries).toEqual(
    getInitialConversationEventPageQuery({ postId: "post-1", teamId: "team-1" }),
  );
  expect(
    options()
      .slice(2, 5)
      .every(({ queries }) => queries === undefined),
  ).toBe(true);
  state.replyId = "reply-1";
  state.row = undefined;
  flushSync();
  expect(options()[1]?.queries).toBeUndefined();
  expect(
    options()
      .slice(3, 5)
      .every(({ queries }) => queries === undefined),
  ).toBe(true);
  dispose();
});

test("lands a chat circle's reply in the pane with the half-page windows around it", () => {
  const landing = { id: "pane-event-1", sortPath: "sort-1" };
  mocks.flag.flagValue = true;
  mocks.read.mockImplementation((getQuery: () => unknown) => ({
    stale: false,
    error: undefined,
    get complete() {
      return true;
    },
    get current() {
      const name = queryName(getQuery());

      if (name === "circleChat.membership") {
        return { team: { id: "team-1", kind: "chat", external: false } };
      }

      return name === "circleChat.paneEvent" ? landing : undefined;
    },
  }));
  const dispose = $effect.root(() => {
    usePostPrefetch(() => ({
      active: true,
      replyId: "reply-1",
      teamId: "team-1",
      postId: "post-1",
      ttl: "2m",
    }));
  });

  try {
    flushSync();
    const warmed = mocks.prefetch.mock.calls
      .map(([getOptions]) => getOptions().queries)
      .filter((query) => query !== undefined)
      .map((query) => JSON.stringify(query));
    const island = permalinkIslandLimit(CIRCLE_CHAT_PANE_PAGE_SIZE);
    const scope = { teamId: "team-1", postId: "post-1" };

    expect(mocks.read.mock.calls.map(([getQuery]) => JSON.stringify(getQuery()))).toContain(
      JSON.stringify(registeredQueries.circleChat.paneEvent({ ...scope, rowKey: "reply-1" })),
    );
    expect(warmed).toEqual(
      expect.arrayContaining(
        [
          getCircleChatPaneEventsPageQuery({
            ...scope,
            dir: "backward",
            limit: island,
            start: landing,
          }),
          getCircleChatPaneEventsPageQuery({
            ...scope,
            dir: "forward",
            limit: island,
            start: landing,
          }),
        ].map((query) => JSON.stringify(query)),
      ),
    );
    expect(warmed).not.toContain(
      JSON.stringify(
        getCircleChatPaneEventsPageQuery({
          ...scope,
          dir: "backward",
          limit: CIRCLE_CHAT_PANE_PAGE_SIZE,
          start: null,
        }),
      ),
    );
    expect(warmed.some((query) => query.includes("conversationEventByRowKey"))).toBe(false);
    expect(warmed).not.toContain(
      JSON.stringify(getInitialConversationEventPageQuery({ postId: "post-1", teamId: "team-1" })),
    );
  } finally {
    dispose();
  }
});
