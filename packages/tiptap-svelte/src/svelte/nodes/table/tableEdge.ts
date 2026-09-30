import type { CommandProps, Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import { Array, Option } from "effect";
import { canGrowTableColumns, canGrowTableRows } from "./limits.ts";
import { positionedTables } from "./traversal.ts";

type TableEdge = "column" | "row";

interface TableEdgeTargetOptions {
  readonly view: EditorView;
  readonly state: EditorState;
  readonly element: HTMLElement;
}

const edgeCellOffset = (table: ProseMirrorNode, edge: TableEdge) => {
  const map = TableMap.get(table);

  return Array.get(map.map, edge === "column" ? map.width - 1 : (map.height - 1) * map.width);
};

const selectEdgeCell =
  (tablePos: number, edge: TableEdge) =>
  ({ tr }: CommandProps) =>
    Option.fromNullable(tr.doc.nodeAt(tablePos)).pipe(
      Option.flatMap((table) => edgeCellOffset(table, edge)),
      Option.match({
        onNone: () => false,
        onSome: (offset) => {
          tr.setSelection(TextSelection.near(tr.doc.resolve(tablePos + offset + 2)));
          return true;
        },
      }),
    );

export const tableEdgeTarget = ({ view, state, element }: TableEdgeTargetOptions) =>
  Option.map(
    Array.findFirst(positionedTables(state.doc), ({ pos }) => view.nodeDOM(pos) === element),
    ({ pos }) => {
      const probe = EditorState.create({
        doc: state.doc,
        selection: TextSelection.near(state.doc.resolve(pos + 1)),
      });

      return {
        pos,
        canGrowColumns: canGrowTableColumns(probe),
        canGrowRows: canGrowTableRows(probe),
      };
    },
  );

export const appendTableColumn = (editor: Editor, tablePos: number) =>
  editor
    .chain()
    .focus()
    .command(selectEdgeCell(tablePos, "column"))
    .addColumnAfter()
    .command(selectEdgeCell(tablePos, "column"))
    .run();

export const appendTableRow = (editor: Editor, tablePos: number) =>
  editor
    .chain()
    .focus()
    .command(selectEdgeCell(tablePos, "row"))
    .addRowAfter()
    .command(selectEdgeCell(tablePos, "row"))
    .run();
