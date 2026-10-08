import type { AgentCapabilities } from "@reintersect/effect/schema";
import type { LucideIcon } from "lucide-react-native";
import type { ComponentType } from "react";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import type { MenuPanelTabKind, PanelTabKind, PanelTabMenuEntry, PanelTabProps } from "./types";
import { m } from "@reintersect/copy/messages";
import { Activity, Bot, FileDiff, Globe } from "lucide-react-native";
import { BrowserTab } from "@/components/agents/browser/BrowserTab";
import { openReviewTab, ReviewPanelTab } from "@/components/agents/review/ReviewPanelTab";
import { ActivityTab } from "./ActivityTab";
import { SubagentTab } from "./SubagentTab";

export interface PanelTabKindDefinition {
  readonly icon: LucideIcon;
  readonly nativeIcon: NativeIconName;
  readonly capability?: keyof AgentCapabilities;
  readonly menu?: PanelTabMenuEntry;
  readonly Tab: ComponentType<PanelTabProps>;
}

export const PANEL_TAB_KINDS: Partial<Record<PanelTabKind, PanelTabKindDefinition>> = {
  activity: {
    icon: Activity,
    nativeIcon: "activity",
    capability: "activity",
    menu: {
      label: () => m.agents_panel_activity_label(),
      requiresWrite: false,
      allowsMany: false,
      open: (panel) => panel.openActivity("menu"),
    },
    Tab: ActivityTab,
  },
  subagent: {
    icon: Bot,
    nativeIcon: "bot",
    capability: "activity",
    Tab: SubagentTab,
  },
  review: {
    icon: FileDiff,
    nativeIcon: "file-diff",
    menu: {
      label: () => m.agents_review_tab_label(),
      requiresWrite: true,
      allowsMany: false,
      open: openReviewTab,
    },
    Tab: ReviewPanelTab,
  },
  browser: {
    icon: Globe,
    nativeIcon: "globe",
    menu: {
      label: () => m.agents_panel_browser_label(),
      requiresWrite: false,
      allowsMany: true,
      open: (panel) =>
        panel.openTab({
          kind: "browser",
          targetId: null,
          path: null,
          title: m.agents_panel_browser_label(),
        }),
    },
    Tab: BrowserTab,
  },
};

const PANEL_TAB_KIND_ORDER: ReadonlyArray<PanelTabKind> = [
  "terminal",
  "activity",
  "review",
  "browser",
  "commandTerminal",
  "subagent",
];

const isPanelTabKind = (kind: string): kind is PanelTabKind => Object.hasOwn(PANEL_TAB_KINDS, kind);

export const panelTabKind = (kind: string) =>
  isPanelTabKind(kind) ? PANEL_TAB_KINDS[kind] : undefined;

export const MENU_PANEL_TAB_KINDS = PANEL_TAB_KIND_ORDER.flatMap((kind): MenuPanelTabKind[] => {
  const definition = PANEL_TAB_KINDS[kind];

  return definition?.menu === undefined ? [] : [{ ...definition, kind, menu: definition.menu }];
});
