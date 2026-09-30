import type { Editor } from "@tiptap/core";
import type { EditorState } from "@tiptap/pm/state";
import { TABLE_MAX_COLUMNS, TABLE_MAX_ROWS } from "@reintersect/tiptap/isomorphic";
import { NodeSelection } from "@tiptap/pm/state";
import { findTable, isInTable, TableMap } from "@tiptap/pm/tables";
import { Option } from "effect";
import { isTableNode } from "./traversal.ts";

const DEFAULT_TABLE = { rows: 3, cols: 3, withHeaderRow: true };

export const tableAtSelection = ({ selection }: EditorState) =>
  selection instanceof NodeSelection && isTableNode(selection.node)
    ? Option.some({ node: selection.node, pos: selection.from })
    : Option.map(Option.fromNullable(findTable(selection.$from)), ({ node, pos }) => ({
        node,
        pos,
      }));

export const canGrowTableColumns = (state: EditorState) =>
  Option.exists(
    tableAtSelection(state),
    ({ node }) => TableMap.get(node).width < TABLE_MAX_COLUMNS,
  );

export const canGrowTableRows = (state: EditorState) =>
  Option.exists(tableAtSelection(state), ({ node }) => node.childCount < TABLE_MAX_ROWS);

export const canInsertTable = (state: EditorState) =>
  state.schema.nodes.table !== undefined && !isInTable(state);

export const insertDefaultTable = (editor: Editor) =>
  canInsertTable(editor.state) && editor.chain().focus().insertTable(DEFAULT_TABLE).run();
