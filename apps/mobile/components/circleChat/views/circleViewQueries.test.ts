/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { CircleViewPreload } from "./circleViewQueries";
import { appLogFiltersFrom, appLogQueryArgs } from "@/components/circleChat/apps/appLogFilters";
import {
  conversationsListArgs,
  NO_CONVERSATIONS_FILTERS,
  startOfWeek,
} from "@/components/circleChat/views/conversations/conversationsFilters";
import { tableListArgs } from "@/components/circleChat/views/table/tableListArgs";
import { DEFAULT_TABLE_SORT } from "@/components/circleChat/views/table/tableSort";
import {
  appLogPageQuery,
  CIRCLE_VIEW_PRELOAD_TTL,
  circleViewPreloadWaves,
  conversationsPageQuery,
} from "./circleViewQueries";

jest.mock("@reintersect/zero", () => {
  const named = (name: string) => (args: unknown) => ({ name, args });

  return {
    APP_STREAM_LOG_PAGE_SIZE: 50,
    APP_STREAM_LOG_STREAMS_MAX: 50,
    CONVERSATIONS_PAGE_SIZE: 50,
    getAppStreamLogPageQuery: named("appStreams.log"),
    getCircleChatConversationsPageQuery: named("circleChat.conversations"),
    queries: {
      appStreams: { forCircle: named("appStreams.forCircle") },
      circleChat: {
        board: named("circleChat.board"),
        recentCards: named("circleChat.recentCards"),
        statuses: named("circleChat.statuses"),
      },
      publicLinks: { circleLinks: named("publicLinks.circleLinks") },
    },
  };
});
jest.mock("@reintersect/zero/helpers", () => ({ SEARCH_TERM_MAX_LENGTH: 100 }));
jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("@/components/chat/model/jestMocks").effectSchemaMock(),
);
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapIsomorphicMock(),
);
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapValidatorsMock(),
);

const TEAM_ID = "team_launch";

const CONVERSATIONS_PAGE_SIZE = 50;

const APP_STREAM_LOG_PAGE_SIZE = 50;

type Zero = Parameters<CircleViewPreload>[0];

const runPreloads = () => {
  const preload = jest.fn(() => ({ cleanup: jest.fn() }));
  const zero = { preload } as unknown as Zero;
  const waves = circleViewPreloadWaves(TEAM_ID);

  for (const wave of waves) {
    for (const start of wave) start(zero);
  }

  return {
    waves,
    queries: preload.mock.calls.map((call: ReadonlyArray<unknown>) => call[0]),
    options: preload.mock.calls.map((call: ReadonlyArray<unknown>) => call[1]),
  };
};

describe("circleViewPreloadWaves", () => {
  it("preloads the page the Conversations view opens with", () => {
    const opened = conversationsPageQuery({
      args: conversationsListArgs({
        teamId: TEAM_ID,
        filters: NO_CONVERSATIONS_FILTERS,
        since: startOfWeek(Date.now()),
      }),
      limit: CONVERSATIONS_PAGE_SIZE,
    });

    expect(runPreloads().queries).toContainEqual(opened);
  });

  it("serves the Table view's default sort from the same conversations page", () => {
    const table = tableListArgs({
      teamId: TEAM_ID,
      filters: NO_CONVERSATIONS_FILTERS,
      sort: DEFAULT_TABLE_SORT,
    });
    const conversations = conversationsListArgs({
      teamId: TEAM_ID,
      filters: NO_CONVERSATIONS_FILTERS,
      since: 0,
    });

    expect(table).toEqual(conversations);
    expect(runPreloads().queries).toContainEqual(
      conversationsPageQuery({ args: table, limit: CONVERSATIONS_PAGE_SIZE }),
    );
  });

  it("preloads the streams and the log page the App streams view opens with", () => {
    const opened = appLogPageQuery({
      teamId: TEAM_ID,
      args: appLogQueryArgs({ filters: appLogFiltersFrom({}), streamIds: ["stream_a"] }),
      limit: APP_STREAM_LOG_PAGE_SIZE,
    });
    const { queries } = runPreloads();

    expect(queries).toContainEqual(opened);
    expect(queries).toContainEqual({ name: "appStreams.forCircle", args: { teamId: TEAM_ID } });
    expect(queries).toContainEqual({ name: "circleChat.recentCards", args: { teamId: TEAM_ID } });
  });

  it("preloads the board, statuses and public links the views read", () => {
    const { queries } = runPreloads();

    expect(queries).toContainEqual({ name: "circleChat.board", args: { teamId: TEAM_ID } });
    expect(queries).toContainEqual({ name: "circleChat.statuses", args: { teamId: TEAM_ID } });
    expect(queries).toContainEqual({ name: "publicLinks.circleLinks", args: { teamId: TEAM_ID } });
  });

  it("starts with the conversations wave and ends with the board", () => {
    const zero = { preload: jest.fn(() => ({ cleanup: jest.fn() })) } as unknown as Zero;
    const waves = circleViewPreloadWaves(TEAM_ID);
    const first = waves[0] ?? [];
    const last = waves.at(-1) ?? [];

    for (const start of first) start(zero);
    for (const start of last) start(zero);

    expect(zero.preload).toHaveBeenCalledWith(
      expect.objectContaining({ name: "circleChat.conversations" }),
      { ttl: CIRCLE_VIEW_PRELOAD_TTL },
    );
    expect(zero.preload).toHaveBeenLastCalledWith(
      { name: "circleChat.board", args: { teamId: TEAM_ID } },
      { ttl: CIRCLE_VIEW_PRELOAD_TTL },
    );
  });

  it("holds every preload for the circle preload TTL", () => {
    const { options } = runPreloads();

    expect(options).toHaveLength(7);
    expect(options.every((option) => (option as { ttl: string }).ttl === "2m")).toBe(true);
  });
});
