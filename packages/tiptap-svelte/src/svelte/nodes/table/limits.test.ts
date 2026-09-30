// @vitest-environment jsdom

import type { Editor, JSONContent } from "@tiptap/core";
import { TABLE_MAX_COLUMNS, TABLE_MAX_ROWS } from "@reintersect/tiptap/isomorphic";
import { Option } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import {
  cellPosition,
  createTableEditor,
  firstTable,
  tableJson,
} from "#svelte/nodes/table/__test__/tableFixtures.ts";
import {
  canGrowTableColumns,
  canGrowTableRows,
  canInsertTable,
  insertDefaultTable,
  tableAtSelection,
} from "./limits.ts";

const editors: Editor[] = [];

const editorWith = (content: JSONContent[]) => {
  const editor = createTableEditor(content);
  editors.push(editor);

  return editor;
};

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
});

describe("tableAtSelection", () => {
  it("finds the table around the caret, a selected table node, and nothing outside", () => {
    const editor = editorWith([tableJson({ rows: 2, columns: 2 }), { type: "paragraph" }]);
    const table = firstTable(editor);

    editor.commands.setTextSelection(cellPosition(editor, 1, 1) + 2);
    expect(tableAtSelection(editor.state)).toEqual(Option.some({ node: table, pos: 0 }));

    editor.commands.setNodeSelection(0);
    expect(tableAtSelection(editor.state)).toEqual(Option.some({ node: table, pos: 0 }));

    editor.commands.setTextSelection(table.nodeSize + 1);
    expect(tableAtSelection(editor.state)).toEqual(Option.none());
  });
});

describe("table growth limits", () => {
  it.each([
    { columns: TABLE_MAX_COLUMNS - 1, expected: true },
    { columns: TABLE_MAX_COLUMNS, expected: false },
  ])("reports column growth $expected at $columns columns", ({ columns, expected }) => {
    const editor = editorWith([tableJson({ rows: 2, columns })]);
    editor.commands.setTextSelection(cellPosition(editor, 0, 0) + 2);

    expect(canGrowTableColumns(editor.state)).toBe(expected);
  });

  it.each([
    { rows: TABLE_MAX_ROWS - 1, expected: true },
    { rows: TABLE_MAX_ROWS, expected: false },
  ])("reports row growth $expected at $rows rows", ({ rows, expected }) => {
    const editor = editorWith([tableJson({ rows, columns: 1 })]);
    editor.commands.setTextSelection(cellPosition(editor, 0, 0) + 2);

    expect(canGrowTableRows(editor.state)).toBe(expected);
  });

  it("never grows outside a table", () => {
    const editor = editorWith([{ type: "paragraph" }]);

    expect(canGrowTableColumns(editor.state)).toBe(false);
    expect(canGrowTableRows(editor.state)).toBe(false);
  });
});

describe("insertDefaultTable", () => {
  it("inserts a 3x3 table with a header row and puts the caret in its first cell", () => {
    const editor = editorWith([{ type: "paragraph" }]);

    expect(insertDefaultTable(editor)).toBe(true);

    const table = firstTable(editor);

    expect(table.childCount).toBe(3);
    expect(table.child(0).firstChild?.type.name).toBe("tableHeader");
    expect(table.child(1).firstChild?.type.name).toBe("tableCell");
    expect(Array.from({ length: 3 }, (_, row) => table.child(row).childCount)).toEqual([3, 3, 3]);
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(editor.state.selection.$from.node(-1).type.name).toBe("tableHeader");
  });

  it("refuses to nest a table inside a cell", () => {
    const editor = editorWith([tableJson({ rows: 1, columns: 1 })]);
    editor.commands.setTextSelection(cellPosition(editor, 0, 0) + 2);
    const before = editor.getJSON();

    expect(canInsertTable(editor.state)).toBe(false);
    expect(insertDefaultTable(editor)).toBe(false);
    expect(editor.getJSON()).toEqual(before);
  });
});
