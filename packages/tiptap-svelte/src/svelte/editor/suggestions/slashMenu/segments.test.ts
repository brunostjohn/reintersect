import type { SlashMenuItem, SlashMenuItemKind } from "./types";
import { describe, expect, it } from "vitest";
import { cycleFilter, itemsInFilter, slashMenuFilters, slashMenuSegments } from "./segments";

const item = (title: string, kind?: SlashMenuItemKind): SlashMenuItem => ({
  title,
  description: "",
  alias: [],
  icon: {} as SlashMenuItem["icon"],
  kind,
  command: () => undefined,
});

const ITEMS = [
  item("Heading 1"),
  item("GitHub", "reference"),
  item("/deploy", "command"),
  item("Deploy checklist", "block"),
  item("Quote", "format"),
];

describe("slash menu segments", () => {
  it("lists only the segments that have items, in a fixed order", () => {
    expect(slashMenuSegments(ITEMS)).toEqual(["commands", "blocks", "format"]);
    expect(slashMenuSegments([item("Quote"), item("Deploy checklist", "block")])).toEqual([
      "blocks",
      "format",
    ]);
    expect(slashMenuSegments([item("GitHub", "reference")])).toEqual([]);
  });

  it("shows the filter bar only when two or more segments have items", () => {
    expect(slashMenuFilters(["blocks", "format"])).toEqual(["all", "blocks", "format"]);
    expect(slashMenuFilters(["format"])).toEqual([]);
  });

  it("keeps references under All only and built-ins under Format", () => {
    const titles = (filter: Parameters<typeof itemsInFilter>[1]) =>
      itemsInFilter(ITEMS, filter).map(({ title }) => title);

    expect(titles("all")).toHaveLength(5);
    expect(titles("format")).toEqual(["Heading 1", "Quote"]);
    expect(titles("commands")).toEqual(["/deploy"]);
    expect(titles("blocks")).toEqual(["Deploy checklist"]);
  });

  it("cycles through the shown filters in both directions", () => {
    const filters = slashMenuFilters(["commands", "format"]);

    expect(cycleFilter({ filters, current: "all", step: 1 })).toBe("commands");
    expect(cycleFilter({ filters, current: "format", step: 1 })).toBe("all");
    expect(cycleFilter({ filters, current: "all", step: -1 })).toBe("format");
    expect(cycleFilter({ filters, current: "blocks", step: 1 })).toBe("commands");
  });
});
