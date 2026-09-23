import { describe, expect, it } from "vitest";
import { compareMatches, createMatchIndex, rankOf } from "./fuzzyMatch";
import { MATCH_EXACT, MATCH_FUZZY, MATCH_NONE, MATCH_PREFIX, MATCH_WORD_PREFIX } from "./textMatch";

interface Page {
  title: string;
  path: string[];
  aliases: string[];
}

const PAGES: Page[] = [
  { title: "Home", path: ["Home"], aliases: ["notifications", "inbox"] },
  { title: "Circles", path: ["Circles"], aliases: [] },
  { title: "Notifications", path: ["Settings", "General", "Notifications"], aliases: [] },
  { title: "Integrations", path: ["Settings", "Workspace", "Integrations"], aliases: [] },
  { title: "Billing", path: ["Settings", "Workspace", "Billing"], aliases: [] },
];

const index = createMatchIndex(PAGES, (page) => page);

const titles = (query: string) =>
  index
    .search(query)
    .toSorted(compareMatches)
    .map(({ item }) => item.title);

const qualityOf = (query: string, title: string) =>
  index.search(query).find(({ item }) => item.title === title)?.quality ?? MATCH_NONE;

describe("rankOf", () => {
  it("puts a title hit above an alias hit of the same quality", () => {
    expect(rankOf(MATCH_PREFIX, MATCH_NONE)).toBeGreaterThan(rankOf(MATCH_NONE, MATCH_PREFIX));
    expect(rankOf(MATCH_FUZZY, MATCH_NONE)).toBeGreaterThan(rankOf(MATCH_NONE, MATCH_FUZZY));
  });

  it("keeps quality ahead of the field", () => {
    expect(rankOf(MATCH_WORD_PREFIX, MATCH_NONE)).toBeGreaterThan(rankOf(MATCH_NONE, MATCH_EXACT));
    expect(rankOf(MATCH_NONE, MATCH_NONE)).toBe(0);
  });
});

describe("createMatchIndex", () => {
  it("orders exact above prefix above word prefix above fuzzy", () => {
    expect(qualityOf("circles", "Circles")).toBe(MATCH_EXACT);
    expect(qualityOf("circ", "Circles")).toBe(MATCH_PREFIX);
    expect(qualityOf("work", "Billing")).toBe(MATCH_PREFIX);
    expect(qualityOf("circels", "Circles")).toBe(MATCH_FUZZY);
  });

  it("caps a parent path segment at prefix so the page itself wins", () => {
    expect(qualityOf("settings", "Billing")).toBe(MATCH_PREFIX);
  });

  it("ranks the title or path above an alias at equal quality", () => {
    expect(titles("notificat")).toEqual(["Notifications", "Home"]);
  });

  it("tolerates a missing letter", () => {
    expect(titles("notifcations")[0]).toBe("Notifications");
  });

  it("tolerates swapped letters", () => {
    expect(titles("integraitons")).toEqual(["Integrations"]);
    expect(titles("circels")).toEqual(["Circles"]);
  });

  it("does not fuzz short queries", () => {
    expect(titles("hme")).toEqual([]);
  });

  it("rejects unrelated text", () => {
    expect(titles("xyzzy")).toEqual([]);
    expect(titles("quarterly roadmap")).toEqual([]);
  });

  it("returns nothing for an empty query", () => {
    expect(index.search("   ")).toEqual([]);
  });

  it("folds case and diacritics", () => {
    expect(titles("BÍLLING")).toEqual(["Billing"]);
  });
});
