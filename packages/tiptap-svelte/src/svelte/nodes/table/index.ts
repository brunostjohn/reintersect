export type { PositionedNode, TableBounds } from "./types.ts";
export { getSvelteTableExtensions, TableEditing } from "./extension.ts";
export {
  canGrowTableColumns,
  canGrowTableRows,
  canInsertTable,
  insertDefaultTable,
  tableAtSelection,
} from "./limits.ts";
export { TablePaste } from "./paste.ts";
export { tableSlashItem } from "./slashItem.ts";
