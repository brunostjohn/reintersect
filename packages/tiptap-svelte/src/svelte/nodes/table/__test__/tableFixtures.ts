import type { JSONContent } from "@tiptap/core";
import { Editor } from "@tiptap/core";
import { TableMap } from "@tiptap/pm/tables";
import { StarterKit } from "@tiptap/starter-kit";
import { getSvelteTableExtensions } from "#svelte/nodes/table/extension.ts";

type CellType = "tableCell" | "tableHeader";

interface TableFixtureOptions {
  readonly rows: number;
  readonly columns: number;
  readonly header?: boolean;
}

export const cellJson = (
  text: string,
  attrs: Record<string, unknown> = {},
  type: CellType = "tableCell",
): JSONContent => ({
  type,
  attrs,
  content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }],
});

export const tableJson = ({ rows, columns, header = false }: TableFixtureOptions): JSONContent => ({
  type: "table",
  content: Array.from({ length: rows }, (_row, row) => ({
    type: "tableRow",
    content: Array.from({ length: columns }, (_cell, column) =>
      cellJson(`r${row}c${column}`, {}, header && row === 0 ? "tableHeader" : "tableCell"),
    ),
  })),
});

export const createTableEditor = (content: JSONContent[]) =>
  new Editor({
    element: document.createElement("div"),
    extensions: [StarterKit, ...getSvelteTableExtensions()],
    content: { type: "doc", content },
  });

export const firstTable = (editor: Editor) => {
  const table = editor.state.doc.firstChild;

  if (table?.type.name !== "table") throw new Error("The document does not start with a table");

  return table;
};

export const cellPosition = (editor: Editor, row: number, column: number) => {
  const table = firstTable(editor);
  const map = TableMap.get(table);

  return 1 + map.positionAt(row, column, table);
};

export const tableShape = (editor: Editor) => {
  const map = TableMap.get(firstTable(editor));

  return { rows: map.height, columns: map.width };
};
