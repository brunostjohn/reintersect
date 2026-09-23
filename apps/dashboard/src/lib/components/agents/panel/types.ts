import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type PanelTabRow = QueryResultType<typeof queries.panelTabs.forConversation>[number];

export type PanelTabsState = "loading" | "error" | "ready";

export type PanelMoveDirection = "left" | "right";

export type PanelTabEdge = "left" | "right";

export interface PanelDragPreview {
  readonly draggedId: string;
  readonly targetId: string;
  readonly edge: PanelTabEdge;
}

export const tabIdFor = (id: string) => `panel-tab-${id}`;

export const panelIdFor = (id: string) => `panel-tabpanel-${id}`;
