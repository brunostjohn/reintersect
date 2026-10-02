import type { AgentCapabilities } from "@reintersect/effect/schema";
import Activity from "@lucide/svelte/icons/activity";
import Bot from "@lucide/svelte/icons/bot";
import SquareTerminal from "@lucide/svelte/icons/square-terminal";
import Terminal from "@lucide/svelte/icons/terminal";
import { m } from "@reintersect/copy/messages";

export type MenuPanelTabKind = "terminal" | "activity";

export type ProgrammaticPanelTabKind = "commandTerminal" | "subagent";

export type PanelTabKind = MenuPanelTabKind | ProgrammaticPanelTabKind;

export type PanelTabIcon = typeof SquareTerminal;

export type PanelTabCapability = keyof AgentCapabilities;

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

export const panelTabKindAvailable = (kind: PanelTabKind, capabilities: AgentCapabilities) => {
  const { capability } = PANEL_TAB_KINDS[kind];

  return capability === undefined || capabilities[capability];
};
