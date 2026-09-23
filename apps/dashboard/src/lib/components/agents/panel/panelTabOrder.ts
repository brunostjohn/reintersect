import type { PositionedRow, ResolveDropOptions, SortableRow } from "$lib/dnd/sortable";
import type { PanelDragPreview, PanelTabEdge } from "./types.ts";
import { previewOrder, resolveDrop } from "$lib/dnd/sortable";

export interface ResolveTabDropOptions {
  readonly tabs: ReadonlyArray<PositionedRow>;
  readonly sourceId: string;
  readonly targetId: string;
  readonly edge: PanelTabEdge;
}

export interface PreviewTabsOptions<T extends SortableRow> extends PanelDragPreview {
  readonly tabs: ReadonlyArray<T>;
}

const dropPositionFor = (edge: PanelTabEdge) => (edge === "left" ? "before" : "after");

export const previewTabs = <T extends SortableRow>({
  tabs,
  draggedId,
  targetId,
  edge,
}: PreviewTabsOptions<T>) =>
  previewOrder({ items: tabs, draggedId, targetId, dropPosition: dropPositionFor(edge) });

export const resolveTabDrop = ({ tabs, sourceId, targetId, edge }: ResolveTabDropOptions) => {
  const options: ResolveDropOptions = {
    items: tabs,
    draggedId: sourceId,
    targetId,
    dropPosition: dropPositionFor(edge),
  };

  if (previewOrder(options) === tabs) return null;

  return resolveDrop(options);
};
