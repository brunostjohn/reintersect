import { describe, expect, it } from "vitest";
import { tableColumns } from "./tableLayout";
import { TABLE_COLUMN_IDS } from "./tableSort";

describe("tableColumns", () => {
  it("hides Phase for a circle on the default statuses", () => {
    expect(tableColumns([])).not.toContain("phase");
    expect(tableColumns([])).toHaveLength(TABLE_COLUMN_IDS.length - 1);
  });

  it("hides Phase while every status reads as its phase", () => {
    const columns = tableColumns([
      { phase: "doing", label: " doing ", state: "active" },
      { phase: "waiting", label: null, state: "active" },
    ]);

    expect(columns).not.toContain("phase");
  });

  it("shows Phase once the circle has a custom or renamed status", () => {
    expect(tableColumns([{ phase: "doing", label: "In review", state: "active" }])).toEqual(
      TABLE_COLUMN_IDS,
    );
  });

  it("ignores statuses that are only proposed or were removed", () => {
    const columns = tableColumns([
      { phase: "doing", label: "In review", state: "proposed" },
      { phase: "done", label: "Shipped", state: "removed" },
    ]);

    expect(columns).not.toContain("phase");
  });
});
