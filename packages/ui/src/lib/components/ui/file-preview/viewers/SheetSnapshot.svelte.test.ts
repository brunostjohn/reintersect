import { cleanup, render } from "@testing-library/svelte";
import { Array } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import SheetSnapshot from "./SheetSnapshot.svelte";

const grid = (rows: number, columns: number) =>
  Array.makeBy(rows, (row) => Array.makeBy(columns, (column) => `r${row}c${column}`));

afterEach(cleanup);

describe("SheetSnapshot", () => {
  it("renders at most sixteen rows and five columns", () => {
    const { container } = render(SheetSnapshot, {
      sheet: { name: "Wide", rows: grid(24, 12), truncated: false },
    });
    const rows = container.querySelectorAll("tr");

    expect(rows).toHaveLength(16);
    expect([...rows].every((row) => row.querySelectorAll("td").length === 5)).toBe(true);
    expect(rows[0]?.textContent).toContain("r0c4");
    expect(container.textContent).not.toContain("r0c5");
    expect(container.textContent).not.toContain("r16c0");
  });

  it("pads short rows to the widest row", () => {
    const { container } = render(SheetSnapshot, {
      sheet: { name: "Ragged", rows: [["Topic", "Note"], ["Hiring"]], truncated: false },
    });
    const rows = container.querySelectorAll("tr");

    expect(rows).toHaveLength(2);
    expect(rows[1]?.querySelectorAll("td")).toHaveLength(2);
  });
});
