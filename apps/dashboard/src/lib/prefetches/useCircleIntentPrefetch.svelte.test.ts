import { queries } from "@reintersect/zero";
import { beforeEach, expect, test, vi } from "vitest";
import { useCircleIntentPrefetch } from "./useCircleIntentPrefetch.svelte";

interface NamedQuery {
  query: { queryName: string };
  args: unknown;
}

interface FeedOptions {
  getTarget: () => unknown;
  ttl?: unknown;
}

const mocks = vi.hoisted(() => ({
  singles: [] as Array<() => unknown>,
  circle: { stale: false, current: undefined as { id: string; slug: string } | undefined },
  surface: { state: "pending" as "pending" | "chat" | "legacy" },
  surfaceOptions: [] as Array<() => unknown>,
  chat: [] as Array<() => unknown>,
  feed: [] as Array<FeedOptions>,
  entry: [] as Array<() => unknown>,
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => unknown) => {
    mocks.singles.push(query);
    return mocks.circle;
  },
}));
vi.mock("./useTeamChatSurface.svelte", () => ({
  useTeamChatSurface: (getOptions: () => unknown) => {
    mocks.surfaceOptions.push(getOptions);
    return mocks.surface;
  },
}));
vi.mock("./useCircleChatPrefetch.svelte", () => ({
  useCircleChatPrefetch: (getOptions: () => unknown) => mocks.chat.push(getOptions),
}));
vi.mock("./useCircleFeedPrefetch.svelte", () => ({
  useCircleFeedPrefetch: (options: FeedOptions) => mocks.feed.push(options),
}));
vi.mock("./useCircleEntryPrefetch.svelte", () => ({
  useCircleEntryPrefetch: (getOptions: () => unknown) => mocks.entry.push(getOptions),
}));

const identity = (query: unknown) => {
  const { query: named, args } = query as NamedQuery;

  return `${named.queryName}:${JSON.stringify(args)}`;
};

const routed = () => ({
  surface: mocks.surfaceOptions[0]?.(),
  chat: mocks.chat[0]?.(),
  feed: mocks.feed[0]?.getTarget(),
  entry: mocks.entry[0]?.(),
});

beforeEach(() => {
  mocks.singles.length = 0;
  mocks.surfaceOptions.length = 0;
  mocks.chat.length = 0;
  mocks.feed.length = 0;
  mocks.entry.length = 0;
  mocks.circle.stale = false;
  mocks.circle.current = undefined;
  mocks.surface.state = "pending";
});

test("reads the circle the way the destination does", () => {
  useCircleIntentPrefetch(() => ({ target: { slug: "product", teamId: "team-1" }, ttl: "2m" }));

  expect(mocks.singles.map((query) => identity(query()))).toEqual([
    identity(queries.circles.thisCircle({ circleSlug: "product" })),
  ]);
});

test("warms a chat circle's shell and the view the link opens, plus its entry data", () => {
  mocks.surface.state = "chat";
  useCircleIntentPrefetch(() => ({
    target: { slug: "product", teamId: "team-1", view: "apps" },
    ttl: "2m",
  }));

  expect(routed()).toEqual({
    surface: { teamId: "team-1", ttl: "2m" },
    chat: { teamId: "team-1", view: "apps", ttl: "2m" },
    feed: undefined,
    entry: { target: { circleSlug: "product", teamId: "team-1" }, chat: true, ttl: "2m" },
  });
  expect(mocks.feed[0]?.ttl).toBe("2m");
});

test("warms a posts circle's feed and memory catch-up instead of the chat", () => {
  mocks.surface.state = "legacy";
  useCircleIntentPrefetch(() => ({ target: { slug: "product", teamId: "team-1" }, ttl: "2m" }));

  expect(routed().chat).toEqual({ teamId: undefined, view: undefined, ttl: "2m" });
  expect(routed().feed).toEqual({ circleSlug: "product", teamId: "team-1" });
  expect(routed().entry).toEqual({
    target: { circleSlug: "product", teamId: "team-1" },
    chat: false,
    ttl: "2m",
  });
});

test("waits for the surface before warming either view or the memory catch-up", () => {
  useCircleIntentPrefetch(() => ({ target: { slug: "product", teamId: "team-1" }, ttl: "2m" }));

  expect(routed().chat).toEqual({ teamId: undefined, view: undefined, ttl: "2m" });
  expect(routed().feed).toBeUndefined();
  expect(routed().entry).toEqual({
    target: { circleSlug: "product", teamId: "team-1" },
    chat: true,
    ttl: "2m",
  });
});

test("learns the circle id from its row when the link only knows the slug", () => {
  mocks.surface.state = "chat";
  useCircleIntentPrefetch(() => ({ target: { slug: "product" }, ttl: "2m" }));

  expect(routed().surface).toEqual({ teamId: undefined, ttl: "2m" });
  expect(routed().entry).toEqual({ target: undefined, chat: true, ttl: "2m" });

  mocks.circle.current = { id: "team-1", slug: "product" };
  mocks.surfaceOptions.length = 0;
  mocks.chat.length = 0;
  mocks.entry.length = 0;
  useCircleIntentPrefetch(() => ({ target: { slug: "product" }, ttl: "2m" }));

  expect(routed().surface).toEqual({ teamId: "team-1", ttl: "2m" });
  expect(routed().chat).toEqual({ teamId: "team-1", view: undefined, ttl: "2m" });
});

test("ignores a row that belongs to another slug", () => {
  mocks.circle.current = { id: "team-9", slug: "design" };
  useCircleIntentPrefetch(() => ({ target: { slug: "product" }, ttl: "2m" }));

  expect(routed().surface).toEqual({ teamId: undefined, ttl: "2m" });
});
