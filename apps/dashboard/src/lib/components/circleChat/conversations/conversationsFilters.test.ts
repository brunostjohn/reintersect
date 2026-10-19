import { describe, expect, it } from "vitest";
import {
  conversationsDisplayFrom,
  conversationsDisplayUrl,
  conversationsEmptyKind,
  conversationsFiltersFrom,
  conversationsFiltersUrl,
  conversationsQueryArgs,
  conversationsSearchTerm,
  NO_CONVERSATIONS_FILTERS,
  startOfWeek,
  statusFilterLabel,
} from "./conversationsFilters";

const VIEW = "https://app.reintersect.com/circles/launch/conversations";

describe("conversationsFiltersFrom", () => {
  it("reads the tab, status, person and search from the URL", () => {
    const params = new URL(`${VIEW}?tab=needsMe&status=agreed&person=member-kai&q=webhook`)
      .searchParams;

    expect(conversationsFiltersFrom(params)).toEqual({
      tab: "needsMe",
      status: "agreed",
      person: "member-kai",
      query: "webhook",
    });
  });

  it("falls back to All for an unknown tab and ignores blank params", () => {
    const params = new URL(`${VIEW}?tab=bogus&status=%20&person=`).searchParams;

    expect(conversationsFiltersFrom(params)).toEqual(NO_CONVERSATIONS_FILTERS);
  });
});

describe("conversationsFiltersUrl", () => {
  it("writes only the filters that are set and keeps the pane open", () => {
    const url = new URL(`${VIEW}?c=post-1&tab=needsMe&q=old`);

    expect(
      conversationsFiltersUrl(url, { tab: "all", status: "cs_review", person: null, query: "  " })
        .search,
    ).toBe("?c=post-1&status=cs_review");
  });
});

describe("conversationsSearchTerm", () => {
  it("trims, caps at the search limit and drops empty searches", () => {
    expect(conversationsSearchTerm("  stripe ")).toBe("stripe");
    expect(conversationsSearchTerm("   ")).toBeUndefined();
    expect(conversationsSearchTerm("x".repeat(140))?.length).toBe(100);
  });
});

describe("conversationsQueryArgs", () => {
  const since = new Date(2026, 9, 5).getTime();

  it("sends a phase as phases and anything else as a circle status", () => {
    expect(
      conversationsQueryArgs({
        teamId: "team-1",
        since,
        filters: { ...NO_CONVERSATIONS_FILTERS, status: "waiting", person: "member-kai" },
      }),
    ).toEqual({ teamId: "team-1", tab: "all", phases: ["waiting"], participant: "member-kai" });
    expect(
      conversationsQueryArgs({
        teamId: "team-1",
        since,
        filters: { ...NO_CONVERSATIONS_FILTERS, status: "cs_review", query: " rota " },
      }),
    ).toEqual({ teamId: "team-1", tab: "all", circleStatusIds: ["cs_review"], search: "rota" });
  });

  it("only sends since for Done this week", () => {
    expect(
      conversationsQueryArgs({
        teamId: "team-1",
        since,
        filters: { ...NO_CONVERSATIONS_FILTERS, tab: "doneSince" },
      }),
    ).toEqual({ teamId: "team-1", tab: "doneSince", since });
  });
});

describe("conversationsEmptyKind", () => {
  it("tells an empty circle, an empty tab and a filtered list apart", () => {
    expect(conversationsEmptyKind(NO_CONVERSATIONS_FILTERS)).toBe("circle");
    expect(conversationsEmptyKind({ ...NO_CONVERSATIONS_FILTERS, tab: "agentWorking" })).toBe(
      "agentWorking",
    );
    expect(
      conversationsEmptyKind({ ...NO_CONVERSATIONS_FILTERS, tab: "needsMe", query: "x" }),
    ).toBe("filtered");
  });
});

describe("startOfWeek", () => {
  it("starts the week on Monday at local midnight", () => {
    const monday = new Date(2026, 9, 5).getTime();

    expect(startOfWeek(new Date(2026, 9, 9, 15, 30).getTime())).toBe(monday);
    expect(startOfWeek(new Date(2026, 9, 11, 23, 0).getTime())).toBe(monday);
    expect(startOfWeek(monday)).toBe(monday);
  });
});

describe("statusFilterLabel", () => {
  const statuses = [
    {
      id: "cs_review",
      phase: "doing" as const,
      label: "In review",
      state: "active" as const,
      position: 0,
      examplePostIds: [],
    },
  ];

  it("names a circle status by its label and a phase by its loop name", () => {
    expect(statusFilterLabel("cs_review", statuses)).toBe("In review");
    expect(statusFilterLabel("agreed", statuses)).toBe("Agreed");
  });

  it("has no label when nothing or an unknown status is picked", () => {
    expect(statusFilterLabel(null, statuses)).toBeNull();
    expect(statusFilterLabel("cs_gone", statuses)).toBeNull();
  });
});

describe("conversation displays", () => {
  it("defaults to List and preserves all filters and the open pane when switching", () => {
    const url = new URL(`${VIEW}?tab=needsMe&status=waiting&person=me&q=launch&c=post-1#reply-1`);
    const board = conversationsDisplayUrl(url, "board");

    expect(conversationsDisplayFrom(url.searchParams)).toBe("list");
    expect(conversationsDisplayFrom(board.searchParams)).toBe("board");
    expect(conversationsFiltersFrom(board.searchParams)).toEqual(
      conversationsFiltersFrom(url.searchParams),
    );
    expect(board.searchParams.get("c")).toBe("post-1");
    expect(board.hash).toBe("#reply-1");
    expect(conversationsDisplayUrl(board, "list").href).toBe(url.href);
    const table = conversationsDisplayUrl(board, "table");

    expect(conversationsDisplayFrom(table.searchParams)).toBe("table");
    expect(conversationsDisplayUrl(table, "list").href).toBe(url.href);
    expect(conversationsDisplayFrom(new URLSearchParams("display=unknown"))).toBe("list");
  });
});
