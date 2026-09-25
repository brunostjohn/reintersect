import SquareTerminal from "@lucide/svelte/icons/square-terminal";
import { m } from "@reintersect/copy/messages";

export type PanelTabKind = "terminal";

export interface PanelTabShortcut {
  readonly ctrl: boolean;
  readonly shift: boolean;
  readonly keys: string;
}

export interface PanelTabKindDefinition {
  readonly kind: PanelTabKind;
  readonly label: string;
  readonly icon: typeof SquareTerminal;
  readonly defaultTitle: (ordinal: number) => string;
  readonly shortcut: PanelTabShortcut;
  readonly requiresWrite: boolean;
  readonly allowsMany: boolean;
}

export const PANEL_TAB_KINDS: Record<PanelTabKind, PanelTabKindDefinition> = {
  terminal: {
    kind: "terminal",
    label: m.agents_panel_terminal_label(),
    icon: SquareTerminal,
    defaultTitle: (ordinal) =>
      ordinal === 1
        ? m.agents_panel_terminal_label()
        : m.agents_panel_terminal_numbered({ ordinal }),
    shortcut: { ctrl: true, shift: true, keys: "`" },
    requiresWrite: true,
    allowsMany: true,
  },
};

export const PANEL_TAB_KIND_LIST = Object.values(PANEL_TAB_KINDS);
