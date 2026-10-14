import { describe, expect, it } from "vitest";
import {
  externalFilterFrom,
  searchQueryFrom,
  withExternalFilter,
  withSearchQuery,
} from "./circlesAllUrl";

describe("externalFilterFrom", () => {
  it("reads external=true as the external filter", () => {
    expect(externalFilterFrom(new URLSearchParams("external=true"))).toBe(true);
  });

  it("treats a missing or other value as every circle", () => {
    expect(externalFilterFrom(new URLSearchParams())).toBe(false);
    expect(externalFilterFrom(new URLSearchParams("external=1"))).toBe(false);
    expect(externalFilterFrom(new URLSearchParams("external=false"))).toBe(false);
  });
});

describe("withExternalFilter", () => {
  const base = new URL("https://app.test/circles/all?q=design#top");

  it("adds the filter and keeps other params", () => {
    const next = withExternalFilter(base, true);

    expect(`${next.pathname}${next.search}${next.hash}`).toBe(
      "/circles/all?q=design&external=true",
    );
  });

  it("drops the filter for every circle", () => {
    const next = withExternalFilter(new URL("https://app.test/circles/all?external=true"), false);

    expect(`${next.pathname}${next.search}`).toBe("/circles/all");
  });
});

describe("search query", () => {
  it("reads and writes the q param, dropping it when blank", () => {
    const base = new URL("https://app.test/circles/all?external=true");
    const searched = withSearchQuery(base, "design");

    expect(searchQueryFrom(searched.searchParams)).toBe("design");
    expect(`${searched.pathname}${searched.search}`).toBe("/circles/all?external=true&q=design");
    expect(withSearchQuery(searched, "  ").search).toBe("?external=true");
    expect(searchQueryFrom(base.searchParams)).toBe("");
  });
});
