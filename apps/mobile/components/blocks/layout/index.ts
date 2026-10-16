import type { BlockNodeRenderers } from "@/components/blocks/core/types";
import { ColumnNode, ColumnsNode, RowNode, StackNode } from "./Layout";

export const layoutNodes: BlockNodeRenderers = {
  uiStack: StackNode,
  uiRow: RowNode,
  uiColumns: ColumnsNode,
  uiColumn: ColumnNode,
};
