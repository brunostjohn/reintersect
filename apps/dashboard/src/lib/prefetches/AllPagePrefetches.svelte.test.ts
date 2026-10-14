import type { CircleSignal } from "$lib/components/circlesAll/circleSignals";
import {
  AGENT_CONVERSATIONS_PAGE_SIZE,
  CIRCLES_DISCOVER_PAGE_SIZE,
  getAgentConversationsPageQuery,
  getCirclesDiscoverPageQuery,
  getPeopleEveryonePageQuery,
  PEOPLE_EVERYONE_PAGE_SIZE,
} from "@reintersect/zero";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { discoverSince } from "$lib/components/circlesAll/circleDiscover.svelte";
import AgentsAllPrefetch from "./AgentsAllPrefetch.svelte";
import CirclesAllPrefetch from "./CirclesAllPrefetch.svelte";
import PeopleAllPrefetch from "./PeopleAllPrefetch.svelte";

interface NamedQuery {
  query: { queryName: string };
  args: unknown;
}

const NOW = new Date(2026, 9, 13, 9, 30).getTime();

const mocks = vi.hoisted(() => ({
  prefetches: [] as Array<() => { queries: unknown; ttl?: unknown }>,
}));

vi.mock("@reintersect/zero-svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/zero-svelte")>()),
  usePrefetch: (getOptions: () => { queries: unknown; ttl?: unknown }) => {
    mocks.prefetches.push(getOptions);
    return {};
  },
}));

const identity = (query: unknown) => {
  const { query: named, args } = query as NamedQuery;

  return `${named.queryName}:${JSON.stringify(args)}`;
};

const warmed = () =>
  mocks.prefetches.map((getOptions) => {
    const { queries: query, ttl } = getOptions();

    return { query: identity(query), ttl };
  });

const peek = (teamId: string, overrides: Partial<CircleSignal> = {}) =>
  ({
    teamId,
    joined: false,
    muted: false,
    waitingCount: 1,
    mentionCount: 0,
    team: { id: teamId, external: false, visibility: "public" },
    ...overrides,
  }) as unknown as CircleSignal;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  mocks.prefetches.length = 0;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("warms the first page /people/all's Everyone list asks for", () => {
  render(PeopleAllPrefetch);

  expect(warmed()).toEqual([
    {
      query: identity(
        getPeopleEveryonePageQuery({
          search: undefined,
          dir: "forward",
          limit: PEOPLE_EVERYONE_PAGE_SIZE,
          start: null,
        }),
      ),
      ttl: "2m",
    },
  ]);
});

test("warms the first page /agents/all's unfiltered list asks for", () => {
  render(AgentsAllPrefetch);

  expect(warmed()).toEqual([
    {
      query: identity(
        getAgentConversationsPageQuery({
          limit: AGENT_CONVERSATIONS_PAGE_SIZE,
          start: null,
          dir: "backward",
          filter: undefined,
        }),
      ),
      ttl: "2m",
    },
  ]);
});

test("warms the Discover preview /circles/all asks for with nothing to exclude", () => {
  render(CirclesAllPrefetch, { signals: [peek("team-joined", { joined: true })] });

  expect(warmed()).toEqual([
    {
      query: identity(
        getCirclesDiscoverPageQuery({
          search: undefined,
          since: discoverSince(NOW),
          excludeTeamIds: undefined,
          dir: "backward",
          limit: CIRCLES_DISCOVER_PAGE_SIZE,
          start: null,
        }),
      ),
      ttl: "2m",
    },
  ]);
});

test("leaves the open circles that need you out of the Discover preview, in order", () => {
  render(CirclesAllPrefetch, {
    signals: [
      peek("team-b"),
      peek("team-quiet", { waitingCount: 0 }),
      peek("team-a", { waitingCount: 0, mentionCount: 2 }),
      peek("team-muted", { muted: true }),
    ],
  });

  expect(warmed()).toEqual([
    {
      query: identity(
        getCirclesDiscoverPageQuery({
          search: undefined,
          since: discoverSince(NOW),
          excludeTeamIds: ["team-a", "team-b"],
          dir: "backward",
          limit: CIRCLES_DISCOVER_PAGE_SIZE,
          start: null,
        }),
      ),
      ttl: "2m",
    },
  ]);
});
