/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { Array } from "effect";
import { createMatchIndex, normalize } from "./searchMatch";

const circles = [
  { name: "Launch room", aliases: ["launch room"] },
  { name: "Café crew", aliases: [] },
  { name: "Design", aliases: ["product design"] },
];

const search = (query: string) =>
  Array.map(
    createMatchIndex(circles, ({ name, aliases }) => ({ title: name, aliases })).search(query),
    ({ item }) => item.name,
  );

describe("normalize", () => {
  it("drops accents, case and extra spaces", () => {
    expect(normalize("  Café   CREW ")).toBe("cafe crew");
  });
});

describe("createMatchIndex", () => {
  it("matches titles by prefix and word prefix", () => {
    expect(search("lau")).toEqual(["Launch room"]);
    expect(search("room")).toEqual(["Launch room"]);
  });

  it("matches without accents", () => {
    expect(search("cafe")).toEqual(["Café crew"]);
  });

  it("matches aliases", () => {
    expect(search("product")).toEqual(["Design"]);
  });

  it("tolerates a typo in longer queries", () => {
    expect(search("desigm")).toEqual(["Design"]);
  });

  it("returns nothing for a blank query", () => {
    expect(search("   ")).toEqual([]);
  });
});
