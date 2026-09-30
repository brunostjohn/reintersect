// @vitest-environment jsdom

import type { Editor, JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import {
  TABLE_CELL_MIN_WIDTH,
  TABLE_COLWIDTH_MAX,
  TABLE_MAX_COLUMNS,
  TABLE_MAX_ROWS,
} from "@reintersect/tiptap/isomorphic";
import { CellSelection } from "@tiptap/pm/tables";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cellPosition,
  createTableEditor,
  firstTable,
  tableJson,
  tableShape,
} from "#svelte/nodes/table/__test__/tableFixtures.ts";

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));

vi.mock("svelte-sonner", () => ({ toast }));

const editors: Editor[] = [];

const editorWith = (content: JSONContent[]) => {
  const editor = createTableEditor(content);
  editors.push(editor);

  return editor;
};

const caretIn = (editor: Editor, row: number, column: number) => {
  editor.commands.setTextSelection(cellPosition(editor, row, column) + 2);
};

const caretCellText = (editor: Editor) => editor.state.selection.$from.parent.textContent;

const press = (editor: Editor, init: KeyboardEventInit) => {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  editor.view.dom.dispatchEvent(event);

  return event.defaultPrevented;
};

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
  toast.mockClear();
});

describe("table growth guard", () => {
  it("adds rows and columns below the limits", () => {
    const editor = editorWith([tableJson({ rows: 2, columns: 2 })]);
    caretIn(editor, 0, 0);

    editor.commands.addColumnAfter();
    editor.commands.addRowAfter();

    expect(tableShape(editor)).toEqual({ rows: 3, columns: 3 });
  });

  it("drops a column added past the column limit", () => {
    const editor = editorWith([tableJson({ rows: 2, columns: TABLE_MAX_COLUMNS })]);
    caretIn(editor, 0, 0);

    editor.commands.addColumnBefore();
    editor.commands.addColumnAfter();

    expect(tableShape(editor)).toEqual({ rows: 2, columns: TABLE_MAX_COLUMNS });
  });

  it("drops a row added past the row limit", () => {
    const editor = editorWith([tableJson({ rows: TABLE_MAX_ROWS, columns: 1 })]);
    caretIn(editor, 0, 0);

    editor.commands.addRowBefore();
    editor.commands.addRowAfter();

    expect(tableShape(editor)).toEqual({ rows: TABLE_MAX_ROWS, columns: 1 });
  });

  it("drops a merge that would span more rows than a cell may", () => {
    const editor = editorWith([tableJson({ rows: 21, columns: 1 })]);
    const selection = CellSelection.create(
      editor.state.doc,
      cellPosition(editor, 0, 0),
      cellPosition(editor, 20, 0),
    );
    editor.view.dispatch(editor.state.tr.setSelection(selection));

    editor.commands.mergeCells();

    expect(firstTable(editor).childCount).toBe(21);
    expect(firstTable(editor).child(0).child(0).attrs.rowspan).toBe(1);
  });

  it("keeps editing text inside a table at the limits", () => {
    const editor = editorWith([tableJson({ rows: 2, columns: TABLE_MAX_COLUMNS })]);
    caretIn(editor, 0, 0);

    editor.commands.insertContent("x");

    expect(caretCellText(editor)).toBe("xr0c0");
  });
});

describe("column width clamp", () => {
  it.each([
    { colwidth: [TABLE_COLWIDTH_MAX + 300], expected: [TABLE_COLWIDTH_MAX] },
    { colwidth: [180.6], expected: [181] },
    { colwidth: [0, 150], expected: [TABLE_CELL_MIN_WIDTH, 150] },
    { colwidth: [150], expected: [150] },
  ])("stores $colwidth as $expected", ({ colwidth, expected }) => {
    const editor = editorWith([tableJson({ rows: 1, columns: 1 })]);
    const pos = cellPosition(editor, 0, 0);
    const cell = editor.state.doc.nodeAt(pos);

    editor.view.dispatch(
      editor.state.tr.setNodeMarkup(pos, undefined, {
        ...cell?.attrs,
        colspan: colwidth.length,
        colwidth,
      }),
    );

    expect(editor.state.doc.nodeAt(pos)?.attrs.colwidth).toEqual(expected);
  });
});

describe("table keyboard", () => {
  it("moves to the next cell with Tab", () => {
    const editor = editorWith([tableJson({ rows: 2, columns: 2 })]);
    caretIn(editor, 0, 0);

    expect(press(editor, { key: "Tab" })).toBe(true);
    expect(caretCellText(editor)).toBe("r0c1");
  });

  it("adds a row with Tab on the last cell and moves into it", () => {
    const editor = editorWith([tableJson({ rows: 2, columns: 2 })]);
    caretIn(editor, 1, 1);

    expect(press(editor, { key: "Tab" })).toBe(true);
    expect(tableShape(editor)).toEqual({ rows: 3, columns: 2 });
    expect(editor.state.selection.$from.node(-2)).toBe(firstTable(editor).child(2));
  });

  it("keeps focus without a new row when Tab on the last cell hits the row limit", () => {
    const editor = editorWith([tableJson({ rows: TABLE_MAX_ROWS, columns: 1 })]);
    caretIn(editor, TABLE_MAX_ROWS - 1, 0);

    expect(press(editor, { key: "Tab" })).toBe(true);
    expect(tableShape(editor)).toEqual({ rows: TABLE_MAX_ROWS, columns: 1 });
    expect(caretCellText(editor)).toBe(`r${TABLE_MAX_ROWS - 1}c0`);
    expect(toast).toHaveBeenCalledWith(m.editor_tables_limit_reached(), expect.anything());
  });

  it("leaves Tab alone outside a table", () => {
    const editor = editorWith([{ type: "paragraph" }]);

    expect(press(editor, { key: "Tab" })).toBe(false);
  });

  it.each([
    { name: "Backspace", init: { key: "Backspace" } },
    { name: "Mod-Backspace", init: { key: "Backspace", ctrlKey: true } },
  ])("deletes a fully selected table with $name", ({ init }) => {
    const editor = editorWith([tableJson({ rows: 2, columns: 2 }), { type: "paragraph" }]);
    const selection = CellSelection.create(
      editor.state.doc,
      cellPosition(editor, 0, 0),
      cellPosition(editor, 1, 1),
    );
    editor.view.dispatch(editor.state.tr.setSelection(selection));

    expect(press(editor, init)).toBe(true);
    expect(editor.state.doc.firstChild?.type.name).toBe("paragraph");
    expect(editor.state.doc.childCount).toBe(1);
  });
});
