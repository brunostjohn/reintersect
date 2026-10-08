import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { rowIsHeader, TableMap } from "@tiptap/pm/tables";
import { Data, Option } from "effect";
import { canGrowTableColumns, canGrowTableRows, tableAtSelection } from "./limits.ts";

export const tableBarStatus = (editor: Editor) =>
  Option.map(tableAtSelection(editor.state), ({ node, pos }) =>
    Data.struct({
      pos,
      editable: editor.isEditable,
      textRange: editor.state.selection instanceof TextSelection && !editor.state.selection.empty,
      headerRow: rowIsHeader(TableMap.get(node), node, 0),
      canGrowColumns: canGrowTableColumns(editor.state),
      canGrowRows: canGrowTableRows(editor.state),
      canMerge: editor.can().mergeCells(),
      canSplit: editor.can().splitCell(),
    }),
  );

export type TableBarStatus = Option.Option.Value<ReturnType<typeof tableBarStatus>>;

export const tableElementAt = (editor: Editor, pos: number) =>
  Option.some(editor).pipe(
    Option.filter(({ isDestroyed }) => !isDestroyed),
    Option.flatMapNullable(({ view }) => view.nodeDOM(pos)),
    Option.filter((node): node is HTMLElement => node instanceof HTMLElement),
  );
