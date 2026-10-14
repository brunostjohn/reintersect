import { APP_STREAM_LOG_STREAMS_MAX } from "@reintersect/zero";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { describe, expect, it } from "vitest";
import {
  appLogFiltersFrom,
  appLogFiltersUrl,
  appLogQueryArgs,
  isAppLogFiltered,
  NO_APP_LOG_FILTERS,
  toggleAppLogStream,
} from "./appLogFilters";

const BASE = "https://app.reintersect.com/circles/product/app-streams";

const filtersOf = (search: string) => appLogFiltersFrom(new URL(`${BASE}${search}`).searchParams);

describe("appLogFiltersFrom", () => {
  it("reads every chosen stream once and the search as typed", () => {
    expect(filtersOf("?stream=github&stream=deploys&stream=github&stream=%20&q=deploy")).toEqual({
      streams: ["github", "deploys"],
      query: "deploy",
    });
  });

  it("reads a notification's single stream link as that app's filter", () => {
    expect(filtersOf("?stream=github")).toEqual({ streams: ["github"], query: "" });
    expect(filtersOf("")).toEqual(NO_APP_LOG_FILTERS);
  });
});

describe("appLogFiltersUrl", () => {
  it("writes the streams and trimmed search and keeps other parameters", () => {
    const url = appLogFiltersUrl(new URL(`${BASE}?c=post-1&stream=old`), {
      streams: ["github", "deploys"],
      query: "  deploy 482 ",
    });

    expect(url.searchParams.get("c")).toBe("post-1");
    expect(url.searchParams.getAll("stream")).toEqual(["github", "deploys"]);
    expect(url.searchParams.get("q")).toBe("deploy 482");
  });

  it("clears both filters", () => {
    const url = appLogFiltersUrl(new URL(`${BASE}?stream=github&q=deploy`), NO_APP_LOG_FILTERS);

    expect(url.search).toBe("");
  });
});

describe("toggleAppLogStream", () => {
  it("adds a stream and takes it away again", () => {
    const one = toggleAppLogStream(NO_APP_LOG_FILTERS, "github");

    expect(one.streams).toEqual(["github"]);
    expect(toggleAppLogStream(one, "deploys").streams).toEqual(["github", "deploys"]);
    expect(toggleAppLogStream(one, "github")).toEqual(NO_APP_LOG_FILTERS);
  });
});

describe("appLogQueryArgs", () => {
  const streamIds = ["github", "deploys", "linear"];

  it("asks for every stream and no search when nothing is chosen", () => {
    const args = appLogQueryArgs({ filters: NO_APP_LOG_FILTERS, streamIds });

    expect(args).toEqual({});
    expect(isAppLogFiltered(args)).toBe(false);
  });

  it("keeps only streams the circle has and trims the search to the query's limit", () => {
    const query = ` ${"a".repeat(SEARCH_TERM_MAX_LENGTH + 10)} `;
    const args = appLogQueryArgs({
      filters: { streams: ["gone", "linear", "github"], query },
      streamIds,
    });

    expect(args).toEqual({
      streamIds: ["linear", "github"],
      search: "a".repeat(SEARCH_TERM_MAX_LENGTH),
    });
    expect(isAppLogFiltered(args)).toBe(true);
  });

  it("falls back to every stream when no chosen stream is left", () => {
    expect(appLogQueryArgs({ filters: { streams: ["gone"], query: "  " }, streamIds })).toEqual({});
  });

  it("caps the chosen streams at the query's limit", () => {
    const many = Array.from({ length: APP_STREAM_LOG_STREAMS_MAX + 5 }, (_, index) => `s${index}`);

    expect(
      appLogQueryArgs({ filters: { streams: many, query: "" }, streamIds: many }).streamIds,
    ).toHaveLength(APP_STREAM_LOG_STREAMS_MAX);
  });
});
