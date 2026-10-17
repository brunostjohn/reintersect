/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { CardEdge } from "./types";
import { cardEdge, cardRows, cardSectionItems, endsCard, startsCard } from "./cardSectionItems";

const EDGES: ReadonlyArray<CardEdge> = ["only", "first", "middle", "last"];

describe("cardEdge", () => {
  it("marks a lone row as the whole card", () => {
    expect(cardEdge(0, 1)).toBe("only");
  });

  it("marks the first, middle and last rows of a longer card", () => {
    expect([0, 1, 2].map((index) => cardEdge(index, 3))).toEqual(["first", "middle", "last"]);
  });

  it("gives a two-row card a first and a last row", () => {
    expect([0, 1].map((index) => cardEdge(index, 2))).toEqual(["first", "last"]);
  });
});

describe("startsCard and endsCard", () => {
  it("round the top of only and first rows", () => {
    expect(EDGES.map(startsCard)).toEqual([true, true, false, false]);
  });

  it("round the bottom of only and last rows", () => {
    expect(EDGES.map(endsCard)).toEqual([true, false, false, true]);
  });
});

describe("cardRows", () => {
  it("pairs each row with its edge", () => {
    expect(cardRows(["a", "b"])).toEqual([
      { row: "a", edge: "first" },
      { row: "b", edge: "last" },
    ]);
  });
});

describe("cardSectionItems", () => {
  const rowKey = (row: string) => row;

  it("flattens headed sections into header, rows and footer", () => {
    expect(
      cardSectionItems({
        rowKey,
        sections: [{ key: "general", header: "General", footer: "Note", rows: ["a", "b"] }],
      }),
    ).toEqual([
      { kind: "header", key: "general:header", title: "General", first: true },
      { kind: "row", key: "general:a", row: "a", edge: "first" },
      { kind: "row", key: "general:b", row: "b", edge: "last" },
      { kind: "footer", key: "general:footer", text: "Note" },
    ]);
  });

  it("opens an unheaded section with a gap", () => {
    expect(cardSectionItems({ rowKey, sections: [{ key: "links", rows: ["a"] }] })).toEqual([
      { kind: "gap", key: "links:gap", first: true },
      { kind: "row", key: "links:a", row: "a", edge: "only" },
    ]);
  });

  it("drops empty sections and keeps edges per section", () => {
    const items = cardSectionItems({
      rowKey,
      sections: [
        { key: "empty", header: "Empty", rows: [] },
        { key: "one", header: "One", rows: ["a", "b", "c"] },
        { key: "two", header: "Two", rows: ["a"] },
      ],
    });

    expect(items.map((item) => item.key)).toEqual([
      "one:header",
      "one:a",
      "one:b",
      "one:c",
      "two:header",
      "two:a",
    ]);
    expect(items.flatMap((item) => (item.kind === "row" ? [item.edge] : []))).toEqual([
      "first",
      "middle",
      "last",
      "only",
    ]);
    expect(items.flatMap((item) => (item.kind === "header" ? [item.first] : []))).toEqual([
      true,
      false,
    ]);
  });

  it("namespaces row keys so the same row can sit in two sections", () => {
    const items = cardSectionItems({
      rowKey,
      sections: [
        { key: "left", rows: ["same"] },
        { key: "right", rows: ["same"] },
      ],
    });

    expect(new Set(items.map((item) => item.key)).size).toBe(items.length);
  });
});
