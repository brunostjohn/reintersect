import { describe, expect, it } from "vitest";
import { HERO_BOARD } from "$lib/components/scenes/hero/entries";
import { compactTableRows, tableRows } from "./conversations";

describe("compactTableRows", () => {
  it("keeps the first six table rows in table order", () => {
    const rows = compactTableRows(HERO_BOARD, "maya");

    expect(HERO_BOARD.length).toBeGreaterThan(6);
    expect(rows).toEqual(tableRows(HERO_BOARD, "maya").slice(0, 6));
  });
});
