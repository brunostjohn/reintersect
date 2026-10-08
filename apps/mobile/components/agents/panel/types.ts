import type { ConversationType } from "@reintersect/database/browser";
import type { QueryResultType } from "@reintersect/database/zero";
import type { AgentCapabilities } from "@reintersect/effect/schema";
import type { queries } from "@reintersect/zero";
import type { AddPanelTabArgsSchema } from "@reintersect/zero/mutations";
import type { LucideIcon } from "lucide-react-native";
import type { NativeIconName } from "@/lib/nativeIcons.generated";

export type ConversationTask = QueryResultType<typeof queries.ai.conversationTasks>[number];

export type PanelTabRow = QueryResultType<typeof queries.panelTabs.forConversation>[number];

export type TaskPhase = "running" | "stillRunning" | "completed" | "failed" | "cancelled" | "lost";

export type ActivitySource = "menu" | "transcript" | "activity";

export type ActivitySurface = "activity" | "subagent";

export type ActivityRowAction = "openSubagent" | "toggleOutput" | "none";

export type ActivitySection = "running" | "finished";

export type PanelTabsState = "loading" | "error" | "ready";

export type PanelMoveDirection = "left" | "right";

type AddPanelTabArgs = typeof AddPanelTabArgsSchema.Type;

type WithoutPlacement<T> = T extends unknown
  ? Omit<T, "id" | "conversationId" | "position">
  : never;

export type OpenTabRequest = WithoutPlacement<AddPanelTabArgs>;

export type PanelTabKind = OpenTabRequest["kind"];

export interface TaskPhaseOptions {
  readonly task: Pick<ConversationTask, "state" | "kind">;
  readonly turnLive: boolean;
}

export interface TaskElapsedOptions {
  readonly task: Pick<ConversationTask, "startedAt" | "finishedAt" | "updatedAt">;
  readonly phase: TaskPhase;
  readonly nowMs: number;
}

export type ActivityListItem =
  | {
      readonly type: "heading";
      readonly key: string;
      readonly section: ActivitySection;
      readonly count: number;
    }
  | { readonly type: "task"; readonly key: string; readonly task: ConversationTask };

export type TaskOutputTarget =
  | { readonly kind: "taskOutput"; readonly conversationId: string; readonly taskId: string }
  | { readonly kind: "commandOutput"; readonly conversationId: string; readonly commandId: string };

export interface TaskOutputChunk {
  readonly cursor: number;
  readonly stream: "Stdout" | "Stderr";
  readonly content: string;
}

export interface ActivityFocus {
  readonly taskId: string;
  readonly nonce: number;
}

export type TabOpenPlan =
  | { readonly type: "reveal"; readonly id: string }
  | { readonly type: "full" }
  | { readonly type: "insert"; readonly position: string; readonly replaced?: PanelTabRow };

export interface ReorderIntent {
  readonly id: string;
  readonly position: string;
  readonly beforeId: string | null;
  readonly afterId: string | null;
}

export interface ConversationActivity {
  readonly tasks: ReadonlyArray<ConversationTask>;
  readonly loading: boolean;
  readonly failed: boolean;
  readonly turnLive: boolean;
  readonly retry: () => void;
  readonly byId: (taskId: string) => ConversationTask | undefined;
  readonly byToolCallId: (toolCallId: string) => ConversationTask | undefined;
  readonly agentTask: (agentIds: ReadonlyArray<string>) => ConversationTask | undefined;
}

export interface PanelTabMenuEntry {
  readonly label: () => string;
  readonly requiresWrite: boolean;
  readonly allowsMany: boolean;
  readonly open: (panel: ConversationPanel) => void;
}

export interface MenuPanelTabKind {
  readonly kind: PanelTabKind;
  readonly icon: LucideIcon;
  readonly nativeIcon: NativeIconName;
  readonly capability?: keyof AgentCapabilities;
  readonly menu: PanelTabMenuEntry;
}

export interface ConversationPanel {
  readonly conversationId: string;
  readonly conversationType: ConversationType;
  readonly canWrite: boolean;
  readonly enabled: boolean;
  readonly activity: ConversationActivity;
  readonly menuKinds: ReadonlyArray<MenuPanelTabKind>;
  readonly open: boolean;
  readonly tabs: ReadonlyArray<PanelTabRow>;
  readonly tabsState: PanelTabsState;
  readonly activeTabId: string | undefined;
  readonly activityFocus: ActivityFocus | undefined;
  readonly setOpen: (open: boolean) => void;
  readonly retry: () => void;
  readonly activate: (id: string) => void;
  readonly canAdd: (kind: PanelTabKind) => boolean;
  readonly openTab: (request: OpenTabRequest) => boolean;
  readonly openActivity: (source: ActivitySource, taskId?: string) => void;
  readonly openSubagent: (taskId: string, source: ActivitySource) => void;
  readonly consumeActivityFocus: (nonce: number) => void;
  readonly renameTab: (id: string, title: string) => void;
  readonly closeTab: (id: string) => void;
  readonly closeOthers: (id: string) => void;
  readonly canMove: (id: string, direction: PanelMoveDirection) => boolean;
  readonly move: (id: string, direction: PanelMoveDirection) => void;
  readonly isTabBusy: (id: string) => boolean;
  readonly setTabBusy: (id: string, busy: boolean) => void;
}

export interface PanelTabProps {
  readonly tab: PanelTabRow;
  readonly panel: ConversationPanel;
  readonly active: boolean;
}
