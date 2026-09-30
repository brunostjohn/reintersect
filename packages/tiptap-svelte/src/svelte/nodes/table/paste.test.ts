// @vitest-environment jsdom

import type { Editor, Extensions, JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import {
  getTableExtensions,
  TABLE_MAX_COLUMNS,
  TABLE_MAX_ROWS,
  tableRows,
} from "@reintersect/tiptap/isomorphic";
import { Editor as TiptapEditor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FileHandler } from "#svelte/nodes/file/fileHandler.ts";
import {
  cellPosition,
  createTableEditor,
  firstTable,
  tableJson,
  tableShape,
} from "#svelte/nodes/table/__test__/tableFixtures.ts";
import { getSvelteTableExtensions, TableEditing } from "./extension.ts";

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));

vi.mock("svelte-sonner", () => ({ toast }));

interface PasteOptions {
  readonly html: string;
  readonly files?: ReadonlyArray<File>;
}

const editors: Editor[] = [];

const track = (editor: Editor) => {
  editors.push(editor);

  return editor;
};

const editorWith = (content: JSONContent[]) => track(createTableEditor(content));

const editorWithExtensions = (extensions: Extensions) =>
  track(
    new TiptapEditor({
      element: document.createElement("div"),
      extensions: [StarterKit, ...extensions],
      content: { type: "doc", content: [{ type: "paragraph" }] },
    }),
  );

const htmlTable = (rows: number, columns: number) =>
  `<table><tbody>${Array.from(
    { length: rows },
    (_row, row) =>
      `<tr>${Array.from({ length: columns }, (_cell, column) => `<td>r${row}c${column}</td>`).join("")}</tr>`,
  ).join("")}</tbody></table>`;

const paste = (editor: Editor, { html, files = [] }: PasteOptions) => {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  const formats: Record<string, string> = { "text/html": html, "text/plain": "" };
  Object.defineProperty(event, "clipboardData", {
    value: { getData: (type: string) => formats[type] ?? "", files },
  });

  editor.view.dom.dispatchEvent(event);
};

const onlyTableRows = (editor: Editor) => tableRows(firstTable(editor).toJSON());

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
  toast.mockClear();
});

describe("table paste", () => {
  it("crops a pasted 25 x 250 table to 200 rows and 20 columns and says so", () => {
    const editor = editorWith([{ type: "paragraph" }]);

    paste(editor, { html: htmlTable(250, 25) });

    const rows = onlyTableRows(editor);

    expect(tableShape(editor)).toEqual({ rows: TABLE_MAX_ROWS, columns: TABLE_MAX_COLUMNS });
    expect(rows[0]?.[0]).toBe("r0c0");
    expect(rows[199]?.[19]).toBe("r199c19");
    expect(toast).toHaveBeenCalledWith(m.editor_tables_paste_cropped(), expect.anything());
    expect(() => editor.state.doc.check()).not.toThrow();
  });

  it("pastes a table inside the limits untouched", () => {
    const editor = editorWith([{ type: "paragraph" }]);

    paste(editor, { html: htmlTable(2, 3) });

    expect(onlyTableRows(editor)).toEqual([
      ["r0c0", "r0c1", "r0c2"],
      ["r1c0", "r1c1", "r1c2"],
    ]);
    expect(toast).not.toHaveBeenCalled();
  });

  it("crops cells pasted into a table to the columns left of the limit", () => {
    const editor = editorWith([tableJson({ rows: 2, columns: 10 })]);
    editor.commands.setTextSelection(cellPosition(editor, 0, 5) + 2);

    paste(editor, { html: htmlTable(3, TABLE_MAX_COLUMNS) });

    const rows = onlyTableRows(editor);

    expect(tableShape(editor)).toEqual({ rows: 3, columns: TABLE_MAX_COLUMNS });
    expect(rows[0]?.slice(4, 6)).toEqual(["r0c4", "r0c0"]);
    expect(rows[0]?.[19]).toBe("r0c14");
    expect(rows[2]?.[5]).toBe("r2c0");
    expect(toast).toHaveBeenCalledWith(m.editor_tables_paste_cropped(), expect.anything());
  });

  it("prefers a pasted spreadsheet table over the image copy on the clipboard", () => {
    const image = new File(["png"], "cells.png", { type: "image/png" });
    const fileHandler = () =>
      FileHandler.configure({ surface: "posts", allowedMimeTypes: [], onPaste: vi.fn() });
    const withoutTablePaste = editorWithExtensions([
      ...getTableExtensions({ resizable: true }),
      TableEditing,
      fileHandler(),
    ]);
    const withTablePaste = editorWithExtensions([...getSvelteTableExtensions(), fileHandler()]);

    paste(withoutTablePaste, { html: htmlTable(2, 2), files: [image] });
    paste(withTablePaste, { html: htmlTable(2, 2), files: [image] });

    expect(withoutTablePaste.state.doc.firstChild?.type.name).toBe("paragraph");
    expect(onlyTableRows(withTablePaste)).toEqual([
      ["r0c0", "r0c1"],
      ["r1c0", "r1c1"],
    ]);
  });
});
