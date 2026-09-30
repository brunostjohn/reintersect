import type { JSONContent } from "@tiptap/core";
import {
  getTableExtensions,
  TABLE_MAX_COLUMNS,
  TABLE_MAX_ROWS,
  tableRows,
} from "@reintersect/tiptap/isomorphic";
import { getSchema } from "@tiptap/core";
import { TableMap } from "@tiptap/pm/tables";
import { StarterKit } from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { cellJson, tableJson } from "#svelte/nodes/table/__test__/tableFixtures.ts";
import { fitTable, tableExceeds, tableNeedsFit } from "./crop.ts";

const schema = getSchema([StarterKit, ...getTableExtensions()]);
const LIMITS = { rows: TABLE_MAX_ROWS, columns: TABLE_MAX_COLUMNS };

const tableOf = (json: JSONContent) => schema.nodeFromJSON(json);

const rowsOf = (...rows: ReadonlyArray<JSONContent>[]): JSONContent => ({
  type: "table",
  content: rows.map((cells) => ({ type: "tableRow", content: [...cells] })),
});

const spansOf = (json: JSONContent) =>
  (json.content ?? []).map((row) =>
    (row.content ?? []).map(({ attrs }) => [attrs?.colspan, attrs?.rowspan]),
  );

describe("fitTable", () => {
  it("crops a 25 x 250 table to the first 200 rows and 20 columns", () => {
    const table = tableOf(tableJson({ rows: 250, columns: 25 }));
    const fitted = fitTable(table, LIMITS);
    const rows = tableRows(fitted.toJSON());

    expect(tableExceeds(table, LIMITS)).toBe(true);
    expect({ width: TableMap.get(fitted).width, height: TableMap.get(fitted).height }).toEqual({
      width: TABLE_MAX_COLUMNS,
      height: TABLE_MAX_ROWS,
    });
    expect(rows[0]?.[0]).toBe("r0c0");
    expect(rows[0]?.[19]).toBe("r0c19");
    expect(rows[199]?.[19]).toBe("r199c19");
    expect(() => fitted.check()).not.toThrow();
  });

  it("narrows a merged cell that crosses the column edge and trims its widths", () => {
    const table = tableOf(
      rowsOf(
        [cellJson("a"), cellJson("wide", { colspan: 3, colwidth: [100, 120, 140] })],
        [cellJson("b"), cellJson("c"), cellJson("d"), cellJson("e")],
      ),
    );
    const fitted = fitTable(table, { rows: 10, columns: 2 }).toJSON();

    expect(tableRows(fitted)).toEqual([
      ["a", "wide"],
      ["b", "c"],
    ]);
    expect(fitted.content?.[0]?.content?.[1]?.attrs).toMatchObject({
      colspan: 1,
      colwidth: [100],
    });
  });

  it("shortens a merged cell that crosses the row edge", () => {
    const table = tableOf(
      rowsOf([cellJson("tall", { rowspan: 3 }), cellJson("a")], [cellJson("b")], [cellJson("c")]),
    );
    const fitted = fitTable(table, { rows: 2, columns: 10 }).toJSON();

    expect(spansOf(fitted)).toEqual([
      [
        [1, 2],
        [1, 1],
      ],
      [[1, 1]],
    ]);
    expect(tableRows(fitted)).toEqual([
      ["tall", "a"],
      ["", "b"],
    ]);
  });

  it("caps a rowspan above the span limit and pads the uncovered slots in place", () => {
    const table = tableOf(
      rowsOf(
        [cellJson("tall", { rowspan: 22 }), cellJson("r0")],
        ...Array.from({ length: 21 }, (_, row) => [cellJson(`r${row + 1}`)]),
      ),
    );
    const fitted = fitTable(table, LIMITS).toJSON();
    const rows = tableRows(fitted);

    expect(tableNeedsFit(table, LIMITS)).toBe(true);
    expect(fitted.content?.[0]?.content?.[0]?.attrs?.rowspan).toBe(20);
    expect(rows[19]).toEqual(["", "r19"]);
    expect(rows[20]).toEqual(["", "r20"]);
    expect(rows[21]).toEqual(["", "r21"]);
    expect(fitted.content?.[20]?.content).toHaveLength(2);
  });

  it("treats an invalid span as a single cell", () => {
    const table = tableOf(rowsOf([cellJson("a", { colspan: 0 }), cellJson("b")]));
    const fitted = fitTable(table, LIMITS).toJSON();

    expect(tableNeedsFit(table, LIMITS)).toBe(true);
    expect(tableRows(fitted)).toEqual([["a", "b"]]);
    expect(spansOf(fitted)).toEqual([
      [
        [1, 1],
        [1, 1],
      ],
    ]);
  });

  it("leaves a table inside the limits alone", () => {
    const table = tableOf(tableJson({ rows: TABLE_MAX_ROWS, columns: TABLE_MAX_COLUMNS }));

    expect(tableNeedsFit(table, LIMITS)).toBe(false);
  });
});
