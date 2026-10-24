import { describe, expect, it } from "vitest";
import { STORY_ADA, storyCard } from "$lib/components/circleChat/board/boardStoryFixtures";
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
  unengagedSplit,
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
      showUnengaged: false,
    });
  });

  it("shows unengaged conversations only when the URL asks for them", () => {
    expect(conversationsFiltersFrom(new URLSearchParams("unengaged=show")).showUnengaged).toBe(
      true,
    );
    expect(conversationsFiltersFrom(new URLSearchParams("unengaged=1")).showUnengaged).toBe(false);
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
      conversationsFiltersUrl(url, {
        tab: "all",
        status: "cs_review",
        person: null,
        query: "  ",
        showUnengaged: false,
      }).search,
    ).toBe("?c=post-1&status=cs_review");
  });

  it("writes the unengaged toggle only when they are shown", () => {
    const url = new URL(`${VIEW}?unengaged=show`);

    expect(
      conversationsFiltersUrl(url, { ...NO_CONVERSATIONS_FILTERS, showUnengaged: true }).search,
    ).toBe("?unengaged=show");
    expect(conversationsFiltersUrl(url, NO_CONVERSATIONS_FILTERS).search).toBe("");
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

describe("unengagedSplit", () => {
  const card = (id: string, engaged: boolean) => ({
    ...storyCard({
      id,
      title: id,
      phase: "discussing",
      people: [STORY_ADA],
      whereStands: null,
      minutes: 5,
      messages: 1,
    }),
    engaged,
  });
  const posted = card("posted", false);
  const asked = card("asked", true);
  const mentioned = card("mentioned", false);
  const rows = [posted, asked, mentioned];

  it("hides conversations nobody has engaged with yet", () => {
    expect(unengagedSplit(rows, { display: "table", filters: NO_CONVERSATIONS_FILTERS })).toEqual({
      rows: [asked],
      unengagedCount: 2,
    });
  });

  it("keeps every row in order, still counting the unengaged ones, once they are shown", () => {
    expect(
      unengagedSplit(rows, {
        display: "board",
        filters: { ...NO_CONVERSATIONS_FILTERS, showUnengaged: true },
      }),
    ).toEqual({ rows, unengagedCount: 2 });
  });

  it("hides nothing in the Needs me tab, so it shows everything its badge counts", () => {
    expect(
      unengagedSplit(rows, {
        display: "table",
        filters: { ...NO_CONVERSATIONS_FILTERS, tab: "needsMe" },
      }),
    ).toEqual({ rows, unengagedCount: 0 });
  });

  it("hides nothing in the List view or while a search is active", () => {
    expect(unengagedSplit(rows, { display: "list", filters: NO_CONVERSATIONS_FILTERS })).toEqual({
      rows,
      unengagedCount: 0,
    });
    expect(
      unengagedSplit(rows, {
        display: "table",
        filters: { ...NO_CONVERSATIONS_FILTERS, query: "posted" },
      }),
    ).toEqual({ rows, unengagedCount: 0 });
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
  it("defaults to Table and preserves all filters and the open pane when switching", () => {
    const url = new URL(`${VIEW}?tab=needsMe&status=waiting&person=me&q=launch&c=post-1#reply-1`);

    expect(conversationsDisplayFrom(url.searchParams)).toBe("table");
    for (const display of ["list", "board", "table"] as const) {
      const switched = conversationsDisplayUrl(url, display);

      expect(conversationsDisplayFrom(switched.searchParams)).toBe(display);
      expect(conversationsFiltersFrom(switched.searchParams)).toEqual(
        conversationsFiltersFrom(url.searchParams),
      );
      expect(switched.searchParams.get("c")).toBe("post-1");
      expect(switched.hash).toBe("#reply-1");
      expect(conversationsDisplayUrl(switched, "table").href).toBe(url.href);
    }
    expect(conversationsDisplayFrom(new URLSearchParams("display=unknown"))).toBe("table");
    expect(conversationsDisplayFrom(new URLSearchParams("display=table"))).toBe("table");
  });
});
