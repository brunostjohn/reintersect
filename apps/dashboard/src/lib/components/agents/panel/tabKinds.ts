import type { AgentCapabilities } from "@reintersect/effect/schema";
import Activity from "@lucide/svelte/icons/activity";
import AppWindow from "@lucide/svelte/icons/app-window";
import Bot from "@lucide/svelte/icons/bot";
import FileDiff from "@lucide/svelte/icons/file-diff";
import Globe from "@lucide/svelte/icons/globe";
import SquareTerminal from "@lucide/svelte/icons/square-terminal";
import Terminal from "@lucide/svelte/icons/terminal";
import { m } from "@reintersect/copy/messages";

export type MenuPanelTabKind = "terminal" | "activity" | "review" | "browser" | "app";

export type ProgrammaticPanelTabKind = "commandTerminal" | "subagent";

export type PanelTabKind = MenuPanelTabKind | ProgrammaticPanelTabKind;

export type PanelTabIcon = typeof SquareTerminal;

export interface PanelCapabilities extends AgentCapabilities {
  readonly browser: boolean;
  readonly app: boolean;
}

export type PanelTabCapability = keyof PanelCapabilities;

export interface PanelTabShortcut {
  readonly ctrl: boolean;
  readonly shift: boolean;
  readonly keys: string;
}

export interface MenuPanelTabKindDefinition {
  readonly kind: MenuPanelTabKind;
  readonly icon: PanelTabIcon;
  readonly label: string;
  readonly defaultTitle: (ordinal: number) => string;
  readonly shortcut?: PanelTabShortcut;
  readonly requiresWrite: boolean;
  readonly allowsMany: boolean;
  readonly capability?: PanelTabCapability;
}

export interface ProgrammaticPanelTabKindDefinition {
  readonly kind: ProgrammaticPanelTabKind;
  readonly icon: PanelTabIcon;
  readonly capability?: PanelTabCapability;
}

export type PanelTabKindDefinition =
  | MenuPanelTabKindDefinition
  | ProgrammaticPanelTabKindDefinition;

export const MENU_PANEL_TAB_KINDS: Record<MenuPanelTabKind, MenuPanelTabKindDefinition> = {
  terminal: {
    kind: "terminal",
    icon: SquareTerminal,
    label: m.agents_panel_terminal_label(),
    defaultTitle: (ordinal) =>
      ordinal === 1
        ? m.agents_panel_terminal_label()
        : m.agents_panel_terminal_numbered({ ordinal }),
    shortcut: { ctrl: true, shift: true, keys: "`" },
    requiresWrite: true,
    allowsMany: true,
  },
  activity: {
    kind: "activity",
    icon: Activity,
    label: m.agents_panel_activity_label(),
    defaultTitle: () => m.agents_panel_activity_label(),
    requiresWrite: false,
    allowsMany: false,
    capability: "activity",
  },
  review: {
    kind: "review",
    icon: FileDiff,
    label: m.agents_review_tab_label(),
    defaultTitle: () => m.agents_review_tab_label(),
    requiresWrite: true,
    allowsMany: false,
  },
  browser: {
    kind: "browser",
    icon: Globe,
    label: m.agents_panel_browser_label(),
    defaultTitle: () => m.agents_panel_browser_label(),
    requiresWrite: false,
    allowsMany: true,
    capability: "browser",
  },
  app: {
    kind: "app",
    icon: AppWindow,
    label: m.agents_panel_app_label(),
    defaultTitle: () => m.agents_panel_app_label(),
    requiresWrite: false,
    allowsMany: false,
    capability: "app",
  },
};

export const PROGRAMMATIC_PANEL_TAB_KINDS: Record<
  ProgrammaticPanelTabKind,
  ProgrammaticPanelTabKindDefinition
> = {
  commandTerminal: { kind: "commandTerminal", icon: Terminal },
  subagent: { kind: "subagent", icon: Bot, capability: "activity" },
};

export const PANEL_TAB_KINDS: Record<PanelTabKind, PanelTabKindDefinition> = {
  ...MENU_PANEL_TAB_KINDS,
  ...PROGRAMMATIC_PANEL_TAB_KINDS,
};

export const MENU_PANEL_TAB_KIND_LIST = Object.values(MENU_PANEL_TAB_KINDS);

export const isPanelTabKind = (kind: string): kind is PanelTabKind =>
  Object.hasOwn(PANEL_TAB_KINDS, kind);

export const panelTabKindAvailable = (kind: PanelTabKind, capabilities: PanelCapabilities) => {
  const { capability } = PANEL_TAB_KINDS[kind];

  return capability === undefined || capabilities[capability];
};
