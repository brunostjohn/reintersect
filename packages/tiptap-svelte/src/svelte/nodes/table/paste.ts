import type { Node as ProseMirrorNode, Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { m } from "@reintersect/copy/messages";
import { TABLE_MAX_COLUMNS, TABLE_MAX_ROWS } from "@reintersect/tiptap/isomorphic";
import { Extension } from "@tiptap/core";
import { Fragment, Slice } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import {
  CellSelection,
  handlePaste,
  isInTable,
  selectionCell,
  TableMap,
  tableNodeTypes,
} from "@tiptap/pm/tables";
import { Array, Option } from "effect";
import { toast } from "svelte-sonner";
import { fitTable, tableExceeds, tableNeedsFit } from "./crop.ts";
import { isTableNode } from "./traversal.ts";

const TABLE_LIMITS = { rows: TABLE_MAX_ROWS, columns: TABLE_MAX_COLUMNS };
const TABLE_PASTE_CROPPED_TOAST_ID = "table-paste-cropped";

const notifyCropped = () => {
  toast(m.editor_tables_paste_cropped(), { id: TABLE_PASTE_CROPPED_TOAST_ID });
};

const tablesIn = (fragment: Fragment): ReadonlyArray<ProseMirrorNode> =>
  Array.flatMap(fragment.content, (node) => (isTableNode(node) ? [node] : tablesIn(node.content)));

const fitTables = (fragment: Fragment): Fragment =>
  Fragment.fromArray(
    Array.map(fragment.content, (node) => {
      if (!isTableNode(node)) return node.copy(fitTables(node.content));

      return tableNeedsFit(node, TABLE_LIMITS) ? fitTable(node, TABLE_LIMITS) : node;
    }),
  );

const fitPastedTables = (slice: Slice) => {
  const tables = tablesIn(slice.content);

  if (!Array.some(tables, (table) => tableNeedsFit(table, TABLE_LIMITS))) return slice;
  if (Array.some(tables, (table) => tableExceeds(table, TABLE_LIMITS))) notifyCropped();

  return new Slice(fitTables(slice.content), slice.openStart, slice.openEnd);
};

const innerContent = (content: Fragment, open: number): Fragment =>
  content.childCount === 1 && (open > 0 || isTableNode(content.child(0)))
    ? innerContent(content.child(0).content, open - 1)
    : content;

const pastedTable = (slice: Slice, schema: ProseMirrorSchema) => {
  const content = innerContent(slice.content, Math.min(slice.openStart, slice.openEnd));
  const role = content.firstChild?.type.spec.tableRole;
  const types = tableNodeTypes(schema);

  if (role === "row") return Option.some(types.table.create(null, content));
  if (role !== "cell" && role !== "header_cell") return Option.none();

  return Option.some(types.table.create(null, types.row.create(null, content)));
};

const roomFromSelectedCell = (view: EditorView) => {
  const $cell = selectionCell(view.state);
  const origin = TableMap.get($cell.node(-1)).findCell($cell.pos - $cell.start(-1));

  return { rows: TABLE_MAX_ROWS - origin.top, columns: TABLE_MAX_COLUMNS - origin.left };
};

const pasteIntoTable = (view: EditorView, event: ClipboardEvent, slice: Slice) =>
  Option.match(pastedTable(slice, view.state.schema), {
    onNone: () => false,
    onSome: (table) => {
      const room = roomFromSelectedCell(view);

      if (view.state.selection instanceof CellSelection || !tableExceeds(table, room)) {
        return handlePaste(view, event, slice);
      }

      notifyCropped();

      return handlePaste(view, event, new Slice(Fragment.from(fitTable(table, room)), 0, 0));
    },
  });

const pasteTableOverFiles = (view: EditorView, event: ClipboardEvent, slice: Slice) => {
  if (tablesIn(slice.content).length === 0) return false;
  if ((event.clipboardData?.files?.length ?? 0) === 0) return false;

  view.dispatch(
    view.state.tr
      .replaceSelection(slice)
      .scrollIntoView()
      .setMeta("paste", true)
      .setMeta("uiEvent", "paste"),
  );

  return true;
};

export const TablePaste = Extension.create({
  name: "tablePaste",
  priority: 1050,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("tablePaste"),
        props: {
          transformPasted: fitPastedTables,
          handlePaste: (view, event, slice) =>
            isInTable(view.state)
              ? pasteIntoTable(view, event, slice)
              : pasteTableOverFiles(view, event, slice),
        },
      }),
    ];
  },
});
