import type { AppLogListFixtureState } from "./AppLogListFixture.test.svelte";
import { m } from "@reintersect/copy/messages";
import { cleanup, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STREAM_CARD_WAIT_MS } from "$lib/components/circleChat/chat/streamCards.svelte";
import { appStreamActivityFixture } from "$lib/story/turnStateFixtures";
import AppLog from "./AppLog.svelte";

interface StreamsQuery {
  current: ReadonlyArray<unknown> | undefined;
  complete: boolean;
  stale: boolean;
  notFound: boolean;
  error: unknown;
  details: unknown;
}

interface CardQuery {
  current: unknown;
  complete: boolean;
  error: unknown;
}

interface QueryRequest {
  readonly query: { readonly queryName: string };
  readonly args: { readonly postId?: string };
}

const world = vi.hoisted(() => ({
  streams: undefined as unknown,
  cards: undefined as unknown,
  list: undefined as unknown,
  ready: [] as Array<() => boolean>,
  cardPosts: [] as Array<string | undefined>,
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (request: () => QueryRequest | undefined) => {
    const named = request();

    if (named?.query.queryName !== "circleChat.streamCard") return world.streams;

    world.cardPosts.push(named.args.postId);

    return world.cards;
  },
}));

vi.mock("./AppLogList.svelte", async () => {
  const Fixture = (await import("./AppLogListFixture.test.svelte")).default as unknown as (
    anchor: unknown,
    props: Record<string, unknown>,
  ) => unknown;

  return {
    default: (anchor: unknown, props: Record<string, unknown>) =>
      Fixture(anchor, Object.assign(props, { list: world.list })),
  };
});

vi.mock("./AppLogToolbar.svelte", () => ({ default: () => undefined }));

vi.mock("$lib/components/circleChat/chat/useStreamCardsPrefetch.svelte", () => ({
  useStreamCardsPrefetch: () => undefined,
}));

vi.mock("./appStreamSubscriptions.svelte", () => ({
  provideAppStreamSubscriptions: () => undefined,
}));

vi.mock("$lib/components/teams/apps/AppStreamsEmptyState.svelte", () => ({
  default: () => undefined,
}));

vi.mock("$lib/components/ui/settings/parts/circle/apps/CreateAppStreamDialog.svelte", () => ({
  default: () => undefined,
}));

vi.mock("$lib/components/teams/apps/useAppStreamUnseen.svelte", () => ({
  useAppStreamUnseen: () => ({ complete: true, counts: new Map(), total: 0 }),
}));

vi.mock("$lib/components/teams/apps/useAppStreamVisit.svelte", () => ({
  useAppStreamVisit: () => ({ countFor: () => 0 }),
}));

vi.mock("$lib/hooks", () => ({
  useCircle: () => ({
    circle: { id: "team-product", name: "Product" },
    thisCircleQuery: { error: undefined, notFound: false, complete: true, stale: false },
  }),
  useCirclePermissions: () => ({
    hasRole: () => false,
    member: { createdAt: 0 },
    query: { complete: true, error: undefined },
  }),
}));

vi.mock("$lib/stores/appStartup.svelte", () => ({
  useAppStartup: () => undefined,
  useAppStartupReady: (read: () => boolean) => {
    world.ready.push(read);
  },
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: () => undefined } }));

vi.mock("$app/navigation", () => ({ goto: () => Promise.resolve() }));

vi.mock("$app/state", () => ({
  page: { url: new URL("https://reintersect.test/circles/product/app-streams") },
}));

const STREAM = {
  id: "stream-github",
  name: "GitHub",
  createdAt: 0,
  revokedAt: null,
  ...appStreamActivityFixture({ id: "stream-github", lastEventAt: 1 }),
  subscriptions: undefined,
};

const mountLog = () => {
  const streams = $state<StreamsQuery>({
    current: undefined,
    complete: false,
    stale: false,
    notFound: false,
    error: undefined,
    details: { type: "unknown" },
  });
  const cards = $state<CardQuery>({ current: undefined, complete: false, error: undefined });
  const list = $state<AppLogListFixtureState>({ landed: false, failed: false });

  world.streams = streams;
  world.cards = cards;
  world.list = list;
  render(AppLog, { teamSlug: "product" });
  flushSync();

  return { streams, cards, list };
};

const landMovedThreads = (list: AppLogListFixtureState) => {
  const moved = { promotedAt: 1 };

  list.rows = [
    { id: "event-1", postId: "post-deploys", post: moved },
    { id: "event-2", postId: "post-deploys", post: moved },
    { id: "event-3", postId: "post-ci", post: { promotedAt: null } },
    { id: "event-4", postId: "post-release", post: moved },
  ];
  list.landed = true;
  flushSync();
};

const settleStreams = (streams: StreamsQuery) => {
  Object.assign(streams, { current: [STREAM], complete: true, details: { type: "complete" } });
  flushSync();
};

const skeletons = () => document.querySelectorAll("[data-app-log-skeleton]");

const appScreen = () => document.querySelector<HTMLElement>("[data-app-log-screen]");

const loadingCover = () => document.querySelector("[data-app-log-loading]");

const startupReady = () => world.ready.every((read) => read());

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  world.streams = undefined;
  world.cards = undefined;
  world.list = undefined;
  world.ready.length = 0;
  world.cardPosts.length = 0;
});

describe("AppLog first load", () => {
  it("covers the screen with one skeleton, toolbar included, while the app streams load", () => {
    mountLog();

    expect(skeletons()).toHaveLength(1);
    expect(document.querySelectorAll("[data-app-log-toolbar-skeleton]")).toHaveLength(1);
    expect(appScreen()).toBeNull();
    expect(startupReady()).toBe(false);
  });

  it("keeps that one skeleton while the first page loads, with the list's own held back", () => {
    const { streams } = mountLog();

    settleStreams(streams);

    expect(skeletons()).toHaveLength(1);
    expect(loadingCover()?.contains(skeletons()[0] ?? null)).toBe(true);
    expect(appScreen()?.inert).toBe(true);
    expect(appScreen()?.classList.contains("invisible")).toBe(true);
    expect(startupReady()).toBe(false);
  });

  it("swaps to the toolbar and rows in one step once the first page lands", () => {
    const { streams, list } = mountLog();

    settleStreams(streams);
    list.landed = true;
    flushSync();

    expect(skeletons()).toHaveLength(0);
    expect(loadingCover()).toBeNull();
    expect(appScreen()?.inert).toBe(false);
    expect(appScreen()?.classList.contains("invisible")).toBe(false);
    expect(document.querySelector("[data-app-log-row]")).not.toBeNull();
    expect(startupReady()).toBe(true);
  });

  it("keeps the cover until the first page's conversation titles have loaded", () => {
    const { streams, cards, list } = mountLog();

    settleStreams(streams);
    landMovedThreads(list);

    expect(world.cardPosts).toStrictEqual(["post-deploys", "post-release"]);
    expect(loadingCover()).not.toBeNull();
    expect(startupReady()).toBe(false);

    cards.complete = true;
    flushSync();

    expect(loadingCover()).toBeNull();
    expect(appScreen()?.classList.contains("invisible")).toBe(false);
    expect(startupReady()).toBe(true);
  });

  it("lifts the cover once the card wait runs out, even when a card read never settles", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { streams, list } = mountLog();

    settleStreams(streams);
    landMovedThreads(list);
    vi.advanceTimersByTime(STREAM_CARD_WAIT_MS - 1);
    flushSync();

    expect(loadingCover()).not.toBeNull();
    expect(appScreen()?.inert).toBe(true);
    expect(startupReady()).toBe(false);

    vi.advanceTimersByTime(1);
    flushSync();

    expect(loadingCover()).toBeNull();
    expect(appScreen()?.inert).toBe(false);
    expect(appScreen()?.classList.contains("invisible")).toBe(false);
    expect(startupReady()).toBe(true);
  });

  it("lets a later reload show only the list's skeleton under the live toolbar", () => {
    const { streams, list } = mountLog();

    settleStreams(streams);
    list.landed = true;
    flushSync();
    list.landed = false;
    flushSync();

    expect(skeletons()).toHaveLength(1);
    expect(loadingCover()).toBeNull();
    expect(appScreen()?.contains(skeletons()[0] ?? null)).toBe(true);
    expect(appScreen()?.inert).toBe(false);
  });

  it("lifts the cover when the first page fails so the list can offer a retry", () => {
    const { streams, list } = mountLog();

    settleStreams(streams);
    list.failed = true;
    flushSync();

    expect(skeletons()).toHaveLength(0);
    expect(loadingCover()).toBeNull();
    expect(document.querySelector("[data-app-log-error]")).not.toBeNull();
    expect(startupReady()).toBe(true);
  });

  it("drops the skeleton and resolves startup when the app streams fail to load", () => {
    const { streams } = mountLog();

    Object.assign(streams, {
      error: { message: "The sync connection dropped" },
      details: { type: "error", retry: () => undefined },
    });
    flushSync();

    expect(skeletons()).toHaveLength(0);
    expect(screen.getByText(m.circles_apps_load_failed())).not.toBeNull();
    expect(startupReady()).toBe(true);
  });
});
