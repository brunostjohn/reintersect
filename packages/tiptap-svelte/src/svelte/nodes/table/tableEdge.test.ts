// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { getTableExtensions } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { findTable, TableMap } from "@tiptap/pm/tables";
import { StarterKit } from "@tiptap/starter-kit";
import { Option } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { appendTableColumn, appendTableRow, tableEdgeTarget } from "./tableEdge.ts";
import { doc, LIMIT_TABLE, MERGED_TABLE } from "./tableStoryFixtures.ts";

const editors: Editor[] = [];

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
});

const createEditor = (content: JSONContent) => {
  const editor = new Editor({
    content,
    element: document.createElement("div"),
    extensions: [StarterKit, ...getTableExtensions()],
  });

  editors.push(editor);

  return editor;
};

const tableShape = (editor: Editor) => {
  const table = editor.state.doc.firstChild;
  const map = table ? TableMap.get(table) : null;

  return { width: map?.width, height: map?.height };
};

const selectedCell = (editor: Editor) => {
  const table = findTable(editor.state.selection.$from);
  const map = table ? TableMap.get(table.node) : null;
  const cell = editor.state.selection.$from.before(3);

  return table && map ? map.findCell(cell - table.start) : null;
};

describe("table edge strips", () => {
  it("appends a column after the last column and moves into it", () => {
    const editor = createEditor(doc(MERGED_TABLE));

    expect(appendTableColumn(editor, 0)).toBe(true);
    expect(tableShape(editor)).toEqual({ width: 5, height: 4 });
    expect(selectedCell(editor)).toMatchObject({ left: 4, top: 0 });
  });

  it("appends a row after the last row and moves into it", () => {
    const editor = createEditor(doc(MERGED_TABLE));

    expect(appendTableRow(editor, 0)).toBe(true);
    expect(tableShape(editor)).toEqual({ width: 4, height: 5 });
    expect(selectedCell(editor)).toMatchObject({ left: 0, top: 4 });
  });

  it("reports growth for the hovered table", () => {
    const editor = createEditor(doc(LIMIT_TABLE));
    const element = editor.view.dom.querySelector<HTMLElement>(".tableWrapper");
    const target = element
      ? tableEdgeTarget({ view: editor.view, state: editor.state, element })
      : Option.none();

    expect(Option.getOrNull(target)).toEqual({ pos: 0, canGrowColumns: false, canGrowRows: true });
  });
});
