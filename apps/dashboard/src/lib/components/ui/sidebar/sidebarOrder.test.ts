import { describe, expect, it } from "vitest";
import { preserveSidebarOrder } from "./sidebarOrder";

const key = (row: { id: string }) => row.id;
const rows = [{ id: "a" }, { id: "b" }, { id: "c" }];

describe("sidebar navigation order", () => {
  it("preserves existing positions when participation or read updates change source ordering", () => {
    expect(
      preserveSidebarOrder({
        rows: [rows[2], rows[0], rows[1]],
        previousIds: ["a", "b", "c"],
        key,
      }),
    ).toEqual(rows);
  });

  it("admits new rows at the top, removes unavailable rows, and uses live row data", () => {
    expect(
      preserveSidebarOrder({
        rows: [
          { id: "b", title: "Updated" },
          { id: "new", title: "New" },
        ],
        previousIds: ["a", "b", "c"],
        key,
      }),
    ).toEqual([
      { id: "new", title: "New" },
      { id: "b", title: "Updated" },
    ]);
  });
});
