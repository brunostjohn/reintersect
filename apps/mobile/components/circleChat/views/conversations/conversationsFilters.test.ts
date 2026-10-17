/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import {
  conversationsEmptyKind,
  conversationsFilterCount,
  conversationsFiltersFrom,
  conversationsQueryArgs,
  conversationsRouteParams,
  conversationsSearchTerm,
  NO_CONVERSATIONS_FILTERS,
  startOfWeek,
  statusFilterGroups,
  statusFilterLabel,
} from "./conversationsFilters";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("@/components/chat/model/jestMocks").effectSchemaMock(),
);
jest.mock("@reintersect/zero/helpers", () => ({ SEARCH_TERM_MAX_LENGTH: 100 }));

const STATUSES = [
  {
    id: "cs_review",
    phase: "doing" as const,
    label: "In review",
    state: "active" as const,
    position: 0,
    examplePostIds: [],
  },
  {
    id: "cs_proposed",
    phase: "doing" as const,
    label: "Proposed",
    state: "proposed" as const,
    position: 1,
    examplePostIds: [],
  },
];

describe("conversationsFiltersFrom", () => {
  it("reads the tab, status and person from the route", () => {
    expect(
      conversationsFiltersFrom({ tab: "needsMe", status: "agreed", person: "member-kai" }),
    ).toEqual({ tab: "needsMe", status: "agreed", person: "member-kai" });
  });

  it("falls back to All for an unknown tab and ignores blank params", () => {
    expect(conversationsFiltersFrom({ tab: "bogus", status: " ", person: "" })).toEqual({
      tab: "all",
      status: null,
      person: null,
    });
  });

  it("takes the first value of a repeated param", () => {
    expect(conversationsFiltersFrom({ tab: ["doneSince", "all"] }).tab).toBe("doneSince");
  });
});

describe("conversationsRouteParams", () => {
  it("writes only the filters that are set", () => {
    expect(
      conversationsRouteParams({ tab: "all", status: "cs_review", person: null, query: "x" }),
    ).toEqual({ tab: undefined, status: "cs_review", person: undefined });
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

describe("conversationsFilterCount", () => {
  it("counts the status and person filters but not the search", () => {
    expect(conversationsFilterCount({ ...NO_CONVERSATIONS_FILTERS, query: "rota" })).toBe(0);
    expect(
      conversationsFilterCount({ ...NO_CONVERSATIONS_FILTERS, status: "done", person: "m-1" }),
    ).toBe(2);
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
  it("names a circle status by its label and a phase by its loop name", () => {
    expect(statusFilterLabel("cs_review", STATUSES)).toBe("In review");
    expect(statusFilterLabel("agreed", STATUSES)).toBe("Agreed");
  });

  it("has no label when nothing or an unknown status is picked", () => {
    expect(statusFilterLabel(null, STATUSES)).toBeNull();
    expect(statusFilterLabel("cs_gone", STATUSES)).toBeNull();
  });
});

describe("statusFilterGroups", () => {
  it("lists every loop phase with its active circle statuses under it", () => {
    const groups = statusFilterGroups(STATUSES);

    expect(groups.map(({ phase }) => phase)).toEqual([
      "discussing",
      "waiting",
      "agreed",
      "decided",
      "doing",
      "done",
      "quiet",
    ]);
    expect(groups.find(({ phase }) => phase === "doing")?.statuses.map(({ id }) => id)).toEqual([
      "cs_review",
    ]);
  });
});
