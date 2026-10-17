import type { AgentCodingCommandState, QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { AgentActivitySource } from "$lib/analytics/types";
import type { ReorderIntent } from "$lib/dnd/sortable";
import type { PanelTabKind, ProgrammaticPanelTabKind } from "./tabKinds.ts";

export type PanelTabRecord = QueryResultType<typeof queries.panelTabs.forConversation>[number];

export type PanelTabRow = PanelTabRecord & {
  readonly kind: PanelTabKind;
};

export type PanelTabsState = "loading" | "error" | "ready";

export type PanelMoveDirection = "left" | "right";

export type PanelTabEdge = "left" | "right";

export interface PanelDragPreview {
  readonly draggedId: string;
  readonly targetId: string;
  readonly edge: PanelTabEdge;
}

export interface AttachableCommand {
  readonly interactive: boolean;
  readonly state: AgentCodingCommandState;
}

export interface CommandTerminalRequest {
  readonly commandId: string;
  readonly command: string;
}

export interface ActivityOpenRequest {
  readonly source: AgentActivitySource;
  readonly taskId?: string;
}

export interface SubagentTabRequest {
  readonly taskId: string;
  readonly description: string;
  readonly source: AgentActivitySource;
}

export type OpenTabRequest =
  | { readonly kind: "activity" | "review" | "app"; readonly title: string }
  | { readonly kind: ProgrammaticPanelTabKind; readonly targetId: string; readonly title: string }
  | {
      readonly kind: "browser";
      readonly targetId: string | null;
      readonly path: string | null;
      readonly title: string;
    };

export type AppTabAvailability = "available" | "pending" | "absent";

export interface AppTabState {
  readonly availability: AppTabAvailability;
  readonly title: string;
}

export interface ActivityFocus {
  readonly taskId: string;
  readonly nonce: number;
}

export type TabOpenPlan =
  | { readonly type: "reveal"; readonly id: string }
  | { readonly type: "full" }
  | {
      readonly type: "insert";
      readonly position: string;
      readonly replaced?: PanelTabRow;
      readonly move?: ReorderIntent;
    };

export const tabIdFor = (id: string) => `panel-tab-${id}`;

export const panelIdFor = (id: string) => `panel-tabpanel-${id}`;
