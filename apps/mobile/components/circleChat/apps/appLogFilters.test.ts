/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import {
  appLogFilterKey,
  appLogFiltersFrom,
  appLogLoadState,
  appLogQueryArgs,
  isAppLogFiltered,
  toggleAppLogStream,
} from "./appLogFilters";

jest.mock("@reintersect/zero", () => ({ APP_STREAM_LOG_STREAMS_MAX: 50 }));
jest.mock("@reintersect/zero/helpers", () => ({ SEARCH_TERM_MAX_LENGTH: 100 }));

const NO_FILTERS = { streams: [], query: "" };

const STREAMS_MAX = 50;

const SEARCH_MAX = 100;

describe("appLogFiltersFrom", () => {
  it("reads every chosen stream once and the search as typed", () => {
    expect(
      appLogFiltersFrom({ stream: ["github", "deploys", "github", " "], q: "deploy" }),
    ).toEqual({ streams: ["github", "deploys"], query: "deploy" });
  });

  it("reads a notification's single stream link as that app's filter", () => {
    expect(appLogFiltersFrom({ stream: "github" })).toEqual({ streams: ["github"], query: "" });
    expect(appLogFiltersFrom({})).toEqual(NO_FILTERS);
  });
});

describe("toggleAppLogStream", () => {
  it("adds a stream and takes it away again", () => {
    const one = toggleAppLogStream(NO_FILTERS, "github");

    expect(one.streams).toEqual(["github"]);
    expect(toggleAppLogStream(one, "deploys").streams).toEqual(["github", "deploys"]);
    expect(toggleAppLogStream(one, "github")).toEqual(NO_FILTERS);
  });
});

describe("appLogQueryArgs", () => {
  const streamIds = ["github", "deploys", "linear"];

  it("asks for every stream and no search when nothing is chosen", () => {
    const args = appLogQueryArgs({ filters: NO_FILTERS, streamIds });

    expect(args).toEqual({});
    expect(isAppLogFiltered(args)).toBe(false);
    expect(appLogFilterKey(args)).toBe("|");
  });

  it("keeps only streams the circle has and trims the search to the query's limit", () => {
    const query = ` ${"a".repeat(SEARCH_MAX + 10)} `;
    const args = appLogQueryArgs({
      filters: { streams: ["gone", "linear", "github"], query },
      streamIds,
    });

    expect(args).toEqual({ streamIds: ["linear", "github"], search: "a".repeat(SEARCH_MAX) });
    expect(isAppLogFiltered(args)).toBe(true);
    expect(appLogFilterKey(args)).toBe(`linear,github|${"a".repeat(SEARCH_MAX)}`);
  });

  it("falls back to every stream when no chosen stream is left", () => {
    expect(appLogQueryArgs({ filters: { streams: ["gone"], query: "  " }, streamIds })).toEqual({});
  });

  it("caps the chosen streams at the query's limit", () => {
    const many = Array.from({ length: STREAMS_MAX + 5 }, (_, index) => `s${index}`);

    expect(
      appLogQueryArgs({ filters: { streams: many, query: "" }, streamIds: many }).streamIds,
    ).toHaveLength(STREAMS_MAX);
  });
});

describe("appLogLoadState", () => {
  it("shows events as soon as any arrive and tells failed, pending and empty apart", () => {
    expect(appLogLoadState({ detailsType: "unknown", count: 2 })).toBe("ready");
    expect(appLogLoadState({ detailsType: "error", count: 0 })).toBe("error");
    expect(appLogLoadState({ detailsType: "unknown", count: 0 })).toBe("loading");
    expect(appLogLoadState({ detailsType: "complete", count: 0 })).toBe("empty");
  });
});
