import type { CircleSignal } from "$lib/components/circlesAll/circleSignals";
import {
  CIRCLE_CHAT_PAGE_SIZE,
  getCircleChatStreamPageQuery,
  getInitialCircleFeedQuery,
  queries,
} from "@reintersect/zero";
import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import { buildBannerPictureSources } from "$lib/attachments/imageSources";
import { useIdleArmed } from "$lib/hooks/useIdleArmed.svelte";
import AppPrefetches from "./AppPrefetches.svelte";
import CircleFeedPrefetch from "./CircleFeedPrefetch.svelte";

const {
  queryMock,
  startupMock,
  pageSizeMock,
  feedQueryMock,
  prefetchMock,
  chatFlagMock,
  signalsMock,
  homeStateMock,
  adminMock,
} = vi.hoisted(() => ({
  queryMock: vi.fn(),
  adminMock: vi.fn(() => false),
  homeStateMock: vi.fn((): { current: unknown; complete: boolean } => ({
    current: undefined,
    complete: false,
  })),
  chatFlagMock: vi.fn((): { flagValue: boolean | undefined; resolved: boolean } => ({
    flagValue: false,
    resolved: true,
  })),
  signalsMock: vi.fn((): { signals: ReadonlyArray<unknown>; now: number } => ({
    signals: [],
    now: 0,
  })),
  startupMock: vi.fn(),
  pageSizeMock: vi.fn(() => 25),
  prefetchMock: vi.fn((_options: () => { queries: unknown; ttl: string }) => ({})),
  feedQueryMock: vi.fn<(query: () => { args: unknown }, options: () => { ttl: string }) => unknown>(
    () => ({ current: [] }),
  ),
}));

vi.mock("@reintersect/zero-svelte", () => ({ usePrefetch: prefetchMock }));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (
    query: () => { args?: { teamId?: string }; query?: { queryName?: string } } | undefined,
    options: () => { ttl: string },
  ) => {
    const request = query();
    const args = request?.args;

    if (request?.query?.queryName === "home.state") return homeStateMock();

    return args?.teamId ? feedQueryMock(() => ({ args }), options) : queryMock(query, options);
  },
}));
vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  useIsPhone: () => ({ current: false }),
}));

vi.mock("$lib/stores/appStartup.svelte", () => ({ useAppStartup: startupMock }));
vi.mock("$lib/stores/circleFeedPageSize", () => ({ useCircleFeedPageSize: pageSizeMock }));
vi.mock("$lib/hooks", () => ({
  useIdleArmed,
  useFeatureFlag: () => ({ flagValue: false }),
  useOrgPermissions: () => ({ hasRole: adminMock }),
}));
vi.mock("$lib/hooks/useCircleChatFlag.svelte", () => ({ useCircleChatFlag: chatFlagMock }));
vi.mock("$lib/components/circlesAll/circleSignals.svelte", () => ({
  useCircleSignals: signalsMock,
}));
vi.mock("$lib/preferences/circleLists.svelte", () => ({
  useCircleLists: () => ({ activeHidden: false }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  feedQueryMock.mockReturnValue({ current: [] });
  chatFlagMock.mockReturnValue({ flagValue: false, resolved: true });
  signalsMock.mockReturnValue({ signals: [], now: 0 });
  homeStateMock.mockReturnValue({ current: undefined, complete: false });
  adminMock.mockReturnValue(false);
});

test("preloads circle banners without sidebar context and follows circle changes", async () => {
  const query = $state({
    current: [
      { id: "membership-1", team: { image: "banners/product.png", slug: "product" } },
      { id: "membership-2", team: { image: null, slug: "design" } },
      { id: "membership-3", team: null },
    ],
  });
  queryMock.mockReturnValue(query);
  const view = render(AppPrefetches);
  const links = document.head.querySelectorAll('link[as="image"]');
  const picture = buildBannerPictureSources({ image: "banners/product.png" });

  expect(links).toHaveLength(2);
  expect(links[0]?.getAttribute("rel")).toBe("preload");
  expect(links[0]?.getAttribute("type")).toBe("image/avif");
  expect(links[0]?.getAttribute("imagesrcset")).toBe(picture?.sources[0]?.srcset);
  expect(links[0]?.getAttribute("imagesizes")).toBe(picture?.sizes);
  expect(links[0]?.getAttribute("fetchpriority")).toBe("low");
  expect(links[1]?.getAttribute("href")).toBe("https://avatar.vercel.sh/design");
  expect(view.container.querySelector("img")).toBeNull();

  query.current = [
    { id: "membership-1", team: { image: "banners/replacement.png", slug: "product" } },
  ];
  await tick();
  expect(document.head.querySelectorAll('link[as="image"]')).toHaveLength(1);
  expect(document.head.querySelector('link[as="image"]')?.getAttribute("imagesrcset")).toBe(
    buildBannerPictureSources({ image: "banners/replacement.png" })?.sources[0]?.srcset,
  );

  query.current = [{ id: "membership-2", team: { image: null, slug: "renamed" } }];
  await tick();
  expect(document.head.querySelectorAll('link[as="image"]')).toHaveLength(1);
  expect(document.head.querySelector('link[as="image"]')?.getAttribute("href")).toBe(
    "https://avatar.vercel.sh/renamed",
  );

  view.unmount();
  expect(document.head.querySelectorAll('link[as="image"]')).toHaveLength(0);
});

test.each([undefined, []])(
  "does not preload while the circle list is absent or empty",
  (current) => {
    queryMock.mockReturnValue({ current });
    render(AppPrefetches);

    expect(document.head.querySelectorAll('link[as="image"]')).toHaveLength(0);
  },
);

test.each([15, 25])(
  "waits for idle and current circle data before preloading %i-row feeds and app streams",
  async (pageSize) => {
    vi.useFakeTimers();
    pageSizeMock.mockReturnValue(pageSize);
    const startup = $state({ pending: true });
    const circles = $state({
      complete: false,
      stale: false,
      current: [{ id: "membership", team: { id: "team-1", slug: "first", image: null } }],
    });
    startupMock.mockReturnValue(startup);
    queryMock.mockReturnValue(circles);
    const view = render(AppPrefetches);
    expect(feedQueryMock).not.toHaveBeenCalled();
    expect(prefetchMock).not.toHaveBeenCalled();
    startup.pending = false;
    await tick();
    circles.complete = true;
    await tick();
    await vi.advanceTimersByTimeAsync(1999);
    expect(feedQueryMock).not.toHaveBeenCalled();
    expect(prefetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await tick();
    expect(feedQueryMock).toHaveBeenCalledOnce();
    expect(prefetchMock).toHaveBeenCalledOnce();
    expect(prefetchMock.mock.calls[0]?.[0]()).toEqual({
      queries: queries.appStreams.forCircle({ teamId: "team-1" }),
      ttl: "2m",
    });
    const query = feedQueryMock.mock.calls[0]?.[0]();
    const options = feedQueryMock.mock.calls[0]?.[1]();
    expect(options.ttl).toBe("2m");
    expect(query.args).toMatchObject({ teamId: "team-1", limit: pageSize });
    circles.complete = false;
    circles.stale = true;
    circles.current = [{ id: "other", team: { id: "team-2", slug: "second", image: null } }];
    await tick();
    await vi.advanceTimersByTimeAsync(1999);
    expect(feedQueryMock).toHaveBeenCalledOnce();
    circles.complete = true;
    await tick();
    expect(feedQueryMock).toHaveBeenCalledOnce();
    expect(prefetchMock).toHaveBeenCalledOnce();
    circles.stale = false;
    await tick();
    expect(feedQueryMock).toHaveBeenCalledTimes(2);
    expect(prefetchMock).toHaveBeenCalledTimes(2);
    expect(prefetchMock.mock.calls[1]?.[0]()).toEqual({
      queries: queries.appStreams.forCircle({ teamId: "team-2" }),
      ttl: "2m",
    });
    expect(feedQueryMock.mock.calls[1]?.[0]().args).toMatchObject({
      teamId: "team-2",
      limit: pageSize,
    });
    circles.complete = false;
    await tick();
    view.unmount();
    await vi.advanceTimersByTimeAsync(2000);
    expect(feedQueryMock).toHaveBeenCalledTimes(2);
    expect(prefetchMock).toHaveBeenCalledTimes(2);
  },
);

test("preloads preview images when background feed data arrives, without opening a circle", async () => {
  const feed = $state<{
    current: {
      post: {
        content: { type: string; content: { type: string; attrs: { src: string } }[] };
        currentDecision: undefined;
      };
    }[];
  }>({ current: [] });
  feedQueryMock.mockReturnValue(feed);
  const view = render(CircleFeedPrefetch, { teamId: "team-1" });
  expect(document.head.querySelector('link[as="image"]')).toBeNull();

  feed.current = Array.from({ length: 8 }, (_, index) => ({
    post: {
      content: { type: "doc", content: [{ type: "image", attrs: { src: `upload${index}` } }] },
      currentDecision: undefined,
    },
  }));
  await tick();
  const links = document.head.querySelectorAll('link[as="image"]');
  expect(links).toHaveLength(6);
  expect(links[0]?.getAttribute("fetchpriority")).toBe("low");
  expect(links[0]?.getAttribute("type")).toBe("image/avif");
  expect(links[0]?.getAttribute("imagesrcset")).toContain("/upload0");
  expect(view.container.querySelector("img")).toBeNull();

  feed.current = [];
  await tick();
  expect(document.head.querySelector('link[as="image"]')).toBeNull();
});

const pinnedChatSignal = (teamId: string, slug: string) =>
  ({
    membership: {},
    team: { id: teamId, slug, name: slug, emoji: "💬", kind: "chat", external: false },
    teamId,
    joined: true,
    pinPosition: "a0",
    muted: false,
    waitingCount: 0,
    waitingAt: null,
    waitingTitle: null,
    mentionCount: 0,
    mentionAt: null,
    unreadCount: 0,
    hasNew: false,
    lastActivityAt: null,
    lastVisitedAt: null,
    joinedAt: 0,
  }) as unknown as CircleSignal;

const prefetchedQueries = () =>
  prefetchMock.mock.calls.flatMap(([options]) => {
    const { queries: query } = options();

    return query === undefined ? [] : [query];
  });

test("warms the chat stream of pinned chat circles instead of their legacy feed", async () => {
  vi.useFakeTimers();
  chatFlagMock.mockReturnValue({ flagValue: true, resolved: true });
  signalsMock.mockReturnValue({ signals: [pinnedChatSignal("team-chat", "chat")], now: 0 });
  startupMock.mockReturnValue({ pending: false });
  queryMock.mockReturnValue({
    complete: true,
    stale: false,
    current: [
      {
        id: "membership-chat",
        team: { id: "team-chat", slug: "chat", image: null, kind: "chat", external: false },
      },
      {
        id: "membership-legacy",
        team: { id: "team-legacy", slug: "legacy", image: null, kind: "posts", external: false },
      },
    ],
  });
  render(AppPrefetches);
  await vi.advanceTimersByTimeAsync(2000);
  await tick();

  expect(feedQueryMock).toHaveBeenCalledOnce();
  expect(feedQueryMock.mock.calls[0]?.[0]().args).toMatchObject({ teamId: "team-legacy" });
  expect(prefetchedQueries()).toContainEqual(
    getCircleChatStreamPageQuery({
      teamId: "team-chat",
      dir: "backward",
      limit: CIRCLE_CHAT_PAGE_SIZE,
      start: null,
    }),
  );
  expect(prefetchedQueries()).toContainEqual(
    queries.circleChat.membership({ teamId: "team-chat" }),
  );
  expect(prefetchedQueries()).toContainEqual(
    queries.circleChat.recentCards({ teamId: "team-chat" }),
  );
  expect(prefetchedQueries()).not.toContainEqual(
    getInitialCircleFeedQuery({ limit: 25, teamId: "team-chat" }),
  );
});

const HOME_NOW = Date.UTC(2026, 9, 13, 9, 41, 12);

const HOUR = 60 * 60 * 1000;

test("keeps Home's arrival window preloaded once startup settles under circle chat", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(HOME_NOW);
  chatFlagMock.mockReturnValue({ flagValue: true, resolved: true });
  const startup = $state({ pending: true });
  const lookedAt = HOME_NOW - 2 * HOUR;
  startupMock.mockReturnValue(startup);
  queryMock.mockReturnValue({ complete: true, stale: false, current: [] });
  homeStateMock.mockReturnValue({
    complete: true,
    current: { lastActiveAt: lookedAt, homeLookedAt: lookedAt, homeSinceAt: lookedAt - 3 * HOUR },
  });
  render(AppPrefetches);
  await vi.advanceTimersByTimeAsync(2000);
  await tick();

  expect(homeStateMock).not.toHaveBeenCalled();

  startup.pending = false;
  await tick();
  await vi.advanceTimersByTimeAsync(2000);
  await tick();

  const visit = { since: lookedAt, until: Date.now() };

  expect(prefetchedQueries()).toEqual(
    expect.arrayContaining([
      queries.home.sinceStatusChanges(visit),
      queries.home.sinceAgentRuns(visit),
      queries.home.riverItems(visit),
      queries.home.aroundCircles(visit),
      queries.activity.openRequestCount(),
    ]),
  );
  expect(prefetchedQueries()).not.toContainEqual(
    queries.home.riverItems({ since: lookedAt - 3 * HOUR }),
  );
  expect(prefetchMock.mock.calls.every(([options]) => options().ttl === "2m")).toBe(true);
});

test("warms an admin's pending invitations only once startup has revealed and gone idle", async () => {
  vi.useFakeTimers();
  adminMock.mockReturnValue(true);
  const startup = $state({ pending: true });
  const pendingInvitations = queries.orgs.pendingInvitations({ search: undefined });
  startupMock.mockReturnValue(startup);
  queryMock.mockReturnValue({ complete: false, stale: false, current: [] });
  render(AppPrefetches);
  await vi.advanceTimersByTimeAsync(2000);
  await tick();

  expect(prefetchedQueries()).not.toContainEqual(pendingInvitations);

  startup.pending = false;
  await tick();

  expect(prefetchedQueries()).not.toContainEqual(pendingInvitations);

  await vi.advanceTimersByTimeAsync(2000);
  await tick();

  expect(prefetchedQueries()).toContainEqual(pendingInvitations);
});
