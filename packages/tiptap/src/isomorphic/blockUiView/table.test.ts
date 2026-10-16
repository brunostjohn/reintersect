import type { TableColumn, TableRow } from "./types.ts";
import { describe, expect, it } from "vitest";
import {
  cellText,
  cellView,
  columnAlign,
  isTableStacked,
  nextSort,
  numberCellText,
  pageCount,
  pageOf,
  sortRows,
  stackedTableRows,
} from "./table.ts";

const COLUMNS: ReadonlyArray<TableColumn> = [
  { key: "name", label: "Name", kind: "text" },
  { key: "count", label: "Count", kind: "number" },
  { key: "state", label: "State", kind: "status" },
  { key: "opened", label: "Opened", kind: "time" },
];

const ROWS: ReadonlyArray<TableRow> = [
  { key: "b", cells: { name: "item 10", count: 3, state: { state: "success", label: "Ok" } } },
  { key: "a", cells: { name: "Item 2", count: 12, state: { state: "failure", label: "Bad" } } },
  { key: "c", cells: { name: "item 1", state: { state: "running", label: "Going" } } },
];

const keys = (rows: ReadonlyArray<TableRow>) => rows.map((row) => row.key);

describe("sortRows", () => {
  it("keeps the authored order without a sort", () => {
    expect(keys(sortRows({ rows: ROWS, columns: COLUMNS, sort: undefined }))).toEqual([
      "b",
      "a",
      "c",
    ]);
  });

  it("sorts text naturally and case-insensitively", () => {
    const sort = { key: "name", direction: "ascending" } as const;

    expect(keys(sortRows({ rows: ROWS, columns: COLUMNS, sort }))).toEqual(["c", "a", "b"]);
  });

  it("sorts numbers and keeps missing cells last in both directions", () => {
    const ascending = { key: "count", direction: "ascending" } as const;
    const descending = { key: "count", direction: "descending" } as const;

    expect(keys(sortRows({ rows: ROWS, columns: COLUMNS, sort: ascending }))).toEqual([
      "b",
      "a",
      "c",
    ]);
    expect(keys(sortRows({ rows: ROWS, columns: COLUMNS, sort: descending }))).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("sorts statuses by urgency", () => {
    const sort = { key: "state", direction: "ascending" } as const;

    expect(keys(sortRows({ rows: ROWS, columns: COLUMNS, sort }))).toEqual(["a", "c", "b"]);
  });

  it("ignores a sort on an unknown column", () => {
    const sort = { key: "missing", direction: "ascending" } as const;

    expect(keys(sortRows({ rows: ROWS, columns: COLUMNS, sort }))).toEqual(["b", "a", "c"]);
  });
});

describe("nextSort", () => {
  it("cycles ascending, descending, then off", () => {
    const first = nextSort(undefined, "name");
    const second = nextSort(first, "name");

    expect(first).toEqual({ key: "name", direction: "ascending" });
    expect(second).toEqual({ key: "name", direction: "descending" });
    expect(nextSort(second, "name")).toBeUndefined();
    expect(nextSort(second, "count")).toEqual({ key: "count", direction: "ascending" });
  });
});

describe("paging", () => {
  it("counts at least one page and slices the requested page", () => {
    const rows = Array.from({ length: 23 }, (_, index) => index);

    expect(pageCount(0, 10)).toBe(1);
    expect(pageCount(23, 10)).toBe(3);
    expect(pageOf({ rows, page: 2, pageSize: 10 })).toEqual([20, 21, 22]);
  });
});

describe("cellView", () => {
  it("reads values by the column kind", () => {
    expect(cellView("time", "2026-10-04")).toEqual({
      kind: "time",
      datetime: "2026-10-04",
      dateOnly: true,
    });
    expect(cellView("text", "2026-10-04")).toEqual({ kind: "text", text: "2026-10-04" });
    expect(cellView("link", { label: "Docs", href: "https://example.com" })).toEqual({
      kind: "link",
      label: "Docs",
      href: "https://example.com",
    });
    expect(cellView("badge", { label: "SEV1", tone: "danger" })).toStrictEqual({
      kind: "badge",
      label: "SEV1",
      tone: "danger",
    });
    expect(cellView("number", undefined)).toEqual({ kind: "empty" });
  });

  it("names a status cell by its state when it has no label", () => {
    expect(cellText(cellView("status", { state: "queued" }))).toBe("Queued");
    expect(cellText(cellView("status", { state: "queued", label: "Waiting" }))).toBe("Waiting");
  });
});

describe("columnAlign", () => {
  it("ends number columns and starts everything else", () => {
    expect(columnAlign({ key: "count", label: "Count", kind: "number" })).toBe("end");
    expect(columnAlign({ key: "name", label: "Name", kind: "text" })).toBe("start");
  });
});

describe("numberCellText", () => {
  it("formats a number cell with its column's display at full density", () => {
    expect(
      numberCellText({
        value: 1_234_567,
        column: {
          key: "spend",
          label: "Spend",
          kind: "number",
          format: "currency",
          currency: "USD",
        },
        hydrated: false,
      }),
    ).toStrictEqual({ text: "$1.23M", exact: "$1,234,567.00", compact: true });
    expect(
      numberCellText({
        value: 18_402,
        column: { key: "jobs", label: "Jobs", kind: "number", unit: "jobs" },
        hydrated: false,
      }).text,
    ).toBe("18,402\u00A0jobs");
  });
});

describe("stackedTableRows", () => {
  it("stacks below 400px", () => {
    expect(isTableStacked(399)).toBe(true);
    expect(isTableStacked(400)).toBe(false);
  });

  it("titles each card with the first column and lists the other filled cells", () => {
    const menu = [{ itemType: "copy", label: "Copy id", copy: "b" }] as const;
    const rows: ReadonlyArray<TableRow> = [
      { ...ROWS[0], href: "https://ci.example.com/b", menu },
      ROWS[2],
    ];

    expect(stackedTableRows({ columns: COLUMNS, rows })).toStrictEqual([
      {
        key: "b",
        titleColumn: COLUMNS[0],
        title: { kind: "text", text: "item 10" },
        fields: [
          { column: COLUMNS[1], view: { kind: "number", value: 3 } },
          { column: COLUMNS[2], view: { kind: "status", state: "success", label: "Ok" } },
        ],
        href: "https://ci.example.com/b",
        menu,
      },
      {
        key: "c",
        titleColumn: COLUMNS[0],
        title: { kind: "text", text: "item 1" },
        fields: [
          { column: COLUMNS[2], view: { kind: "status", state: "running", label: "Going" } },
        ],
        href: undefined,
        menu: undefined,
      },
    ]);
  });

  it("stacks nothing without columns", () => {
    expect(stackedTableRows({ columns: [], rows: ROWS })).toStrictEqual([]);
  });
});
