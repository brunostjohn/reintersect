import { queries } from "@reintersect/zero";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { describe, expect, it, vi } from "vitest";
import {
  getInitialStoriesPageQuery,
  getStoriesPageQuery,
  getStoryRowQuery,
  STORIES_PAGE_SIZE,
  storiesEmptyKind,
  storiesFilterFrom,
  storiesPhaseFrom,
  storiesQueryFrom,
  storiesSearchTerm,
  storyPath,
  toStoryStartRow,
  withStoriesFilter,
  withStoriesPhase,
  withStoriesQuery,
} from "./storiesPage";

vi.mock("$app/paths", () => ({
  resolve: (route: string, params: Record<string, string>) =>
    route
      .replace(/\/\([^)]+\)/gu, "")
      .replace(/\[(\w+)\]/gu, (_, key: string) => params[key] ?? ""),
}));

const at = (search: string) => new URL(`https://app.reintersect.com/stories${search}`);

describe("getInitialStoriesPageQuery", () => {
  it("builds the first page the list and the prefetch share, key order included", () => {
    const request = getInitialStoriesPageQuery({ view: "live", q: undefined });

    expect(request).toEqual(
      queries.stories.page({
        view: "live",
        dir: "backward",
        limit: STORIES_PAGE_SIZE,
        start: null,
      }),
    );
    expect(JSON.stringify(request.args)).toBe(
      JSON.stringify({ view: "live", dir: "backward", limit: STORIES_PAGE_SIZE, start: null }),
    );
  });

  it("carries a search term only when there is one", () => {
    const request = getInitialStoriesPageQuery({ view: "dismissed", q: "mobile" });

    expect(JSON.stringify(request.args)).toBe(
      JSON.stringify({
        view: "dismissed",
        q: "mobile",
        dir: "backward",
        limit: STORIES_PAGE_SIZE,
        start: null,
      }),
    );
  });
});

describe("getStoriesPageQuery", () => {
  it("carries a phase only when one is chosen, after the search", () => {
    const request = getStoriesPageQuery({
      view: "live",
      q: "app",
      phase: "doing",
      dir: "backward",
      limit: 10,
      start: null,
    });

    expect(JSON.stringify(request.args)).toBe(
      JSON.stringify({
        view: "live",
        q: "app",
        phase: "doing",
        dir: "backward",
        limit: 10,
        start: null,
      }),
    );
    expect(
      getStoriesPageQuery({
        view: "live",
        q: undefined,
        phase: undefined,
        dir: "backward",
        limit: 10,
        start: null,
      }),
    ).toEqual(queries.stories.page({ view: "live", dir: "backward", limit: 10, start: null }));
  });

  it("pages from a cursor built out of the row's sort keys", () => {
    const start = toStoryStartRow({ id: "story_a", phaseRank: 4, lastActivityAt: 1000 });

    expect(start).toEqual({ id: "story_a", phaseRank: 4, lastActivityAt: 1000 });
    expect(
      getStoriesPageQuery({ view: "live", q: undefined, dir: "backward", limit: 10, start }),
    ).toEqual(queries.stories.page({ view: "live", dir: "backward", limit: 10, start }));
  });
});

describe("getStoryRowQuery", () => {
  it("reads one row under the same view and search as the list", () => {
    expect(getStoryRowQuery({ view: "live", q: "app", id: "story_a" })).toEqual(
      queries.stories.row({ view: "live", q: "app", id: "story_a" }),
    );
    expect(getStoryRowQuery({ view: "live", q: undefined, id: "story_a" })).toEqual(
      queries.stories.row({ view: "live", id: "story_a" }),
    );
    expect(getStoryRowQuery({ view: "live", q: undefined, phase: "done", id: "story_a" })).toEqual(
      queries.stories.row({ view: "live", phase: "done", id: "story_a" }),
    );
  });
});

describe("storiesSearchTerm", () => {
  it("trims, drops empty input and stays within the search limit", () => {
    expect(storiesSearchTerm("  mobile app  ")).toBe("mobile app");
    expect(storiesSearchTerm("   ")).toBeUndefined();
    expect(storiesSearchTerm(`${"a".repeat(SEARCH_TERM_MAX_LENGTH - 1)} b`)).toBe(
      "a".repeat(SEARCH_TERM_MAX_LENGTH - 1),
    );
  });
});

describe("filter and search params", () => {
  it("reads Dismissed only from an exact value and defaults to Live", () => {
    expect(storiesFilterFrom(at("?filter=dismissed").searchParams)).toBe("dismissed");
    expect(storiesFilterFrom(at("?filter=other").searchParams)).toBe("live");
    expect(storiesFilterFrom(at("").searchParams)).toBe("live");
  });

  it("writes the filter without touching the view or search", () => {
    expect(withStoriesFilter(at("?view=list&q=app#x"), "dismissed").toString()).toBe(
      "https://app.reintersect.com/stories?view=list&q=app&filter=dismissed",
    );
    expect(withStoriesFilter(at("?filter=dismissed&q=app"), "live").toString()).toBe(
      "https://app.reintersect.com/stories?q=app",
    );
  });

  it("reads a phase only from a known value and writes it beside the other params", () => {
    expect(storiesPhaseFrom(at("?phase=waiting").searchParams)).toBe("waiting");
    expect(storiesPhaseFrom(at("?phase=agreed").searchParams)).toBeUndefined();
    expect(storiesPhaseFrom(at("").searchParams)).toBeUndefined();
    expect(withStoriesPhase(at("?view=list&q=app#x"), "doing").toString()).toBe(
      "https://app.reintersect.com/stories?view=list&q=app&phase=doing",
    );
    expect(withStoriesPhase(at("?phase=doing&q=app"), undefined).toString()).toBe(
      "https://app.reintersect.com/stories?q=app",
    );
  });

  it("keeps the typed search in the URL and clears it when blank", () => {
    expect(storiesQueryFrom(at("?q=mobile").searchParams)).toBe("mobile");
    expect(storiesQueryFrom(at("").searchParams)).toBe("");
    expect(withStoriesQuery(at(""), "mobile ").toString()).toBe(
      "https://app.reintersect.com/stories?q=mobile+",
    );
    expect(withStoriesQuery(at("?q=mobile"), "  ").toString()).toBe(
      "https://app.reintersect.com/stories",
    );
  });
});

describe("storiesEmptyKind", () => {
  it("names a search miss first, then a phase miss, then the dismissed view, then no stories", () => {
    expect(storiesEmptyKind({ view: "dismissed", q: "app", phase: "doing" })).toBe("noResults");
    expect(storiesEmptyKind({ view: "dismissed", q: undefined, phase: "doing" })).toBe("filtered");
    expect(storiesEmptyKind({ view: "dismissed", q: "app" })).toBe("noResults");
    expect(storiesEmptyKind({ view: "dismissed", q: undefined })).toBe("dismissed");
    expect(storiesEmptyKind({ view: "live", q: undefined })).toBe("empty");
  });
});

describe("storyPath", () => {
  it("points at the story page", () => {
    expect(storyPath("story_a")).toBe("/stories/story_a");
  });
});
