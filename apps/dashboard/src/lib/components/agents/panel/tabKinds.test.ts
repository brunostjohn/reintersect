import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { describe, expect, it } from "vitest";
import {
  isPanelTabKind,
  MENU_PANEL_TAB_KIND_LIST,
  MENU_PANEL_TAB_KINDS,
  PANEL_TAB_KINDS,
  type PanelCapabilities,
  PROGRAMMATIC_PANEL_TAB_KINDS,
  panelTabKindAvailable,
} from "./tabKinds.ts";

describe("panel tab kinds", () => {
  it("offers only menu kinds in the New tab menu and its shortcuts", () => {
    expect(MENU_PANEL_TAB_KIND_LIST.map(({ kind }) => kind)).toStrictEqual([
      "terminal",
      "activity",
      "review",
      "browser",
    ]);
    expect(MENU_PANEL_TAB_KIND_LIST.map(({ shortcut }) => shortcut)).toStrictEqual([
      { ctrl: true, shift: true, keys: "`" },
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("lets anyone who can read open several Browser tabs", () => {
    expect(MENU_PANEL_TAB_KINDS.browser).toMatchObject({
      label: "Browser",
      requiresWrite: false,
      allowsMany: true,
      capability: "browser",
    });
  });

  it("lets anyone who can read open a single Activity tab", () => {
    expect(MENU_PANEL_TAB_KINDS.activity).toMatchObject({
      label: "Activity",
      requiresWrite: false,
      allowsMany: false,
      capability: "activity",
    });
    expect(MENU_PANEL_TAB_KINDS.activity.defaultTitle(2)).toBe("Activity");
  });

  it("keeps a single Review tab for people who can edit, whatever the agent", () => {
    expect(MENU_PANEL_TAB_KINDS.review).toMatchObject({
      label: "Review",
      requiresWrite: true,
      allowsMany: false,
    });
    expect(MENU_PANEL_TAB_KINDS.review.capability).toBeUndefined();
    expect(MENU_PANEL_TAB_KINDS.review.defaultTitle(3)).toBe("Review");
  });

  it("keeps programmatic kinds out of the New tab menu while still rendering them", () => {
    const menuKinds = new Set<string>(MENU_PANEL_TAB_KIND_LIST.map(({ kind }) => kind));

    expect(Object.keys(PROGRAMMATIC_PANEL_TAB_KINDS)).toStrictEqual([
      "commandTerminal",
      "subagent",
    ]);
    expect(Object.keys(PROGRAMMATIC_PANEL_TAB_KINDS).some((kind) => menuKinds.has(kind))).toBe(
      false,
    );
    expect(PANEL_TAB_KINDS.commandTerminal.icon).toBeDefined();
    expect(PANEL_TAB_KINDS.subagent.icon).toBeDefined();
  });

  it("renders only the kinds it defines and filters the rest", () => {
    expect(isPanelTabKind("terminal")).toBe(true);
    expect(isPanelTabKind("commandTerminal")).toBe(true);
    expect(isPanelTabKind("activity")).toBe(true);
    expect(isPanelTabKind("subagent")).toBe(true);
    expect(isPanelTabKind("review")).toBe(true);
    expect(isPanelTabKind("browser")).toBe(true);
  });

  it("offers Activity and subagent tabs to every agent that reports tasks", () => {
    const available = (capabilities: PanelCapabilities) =>
      Object.keys(PANEL_TAB_KINDS).filter((kind) =>
        panelTabKindAvailable(kind as keyof typeof PANEL_TAB_KINDS, capabilities),
      );
    const everyKind = ["terminal", "activity", "review", "browser", "commandTerminal", "subagent"];

    expect(available({ ...AGENT_CAPABILITIES.codex, browser: true })).toStrictEqual(everyKind);
    expect(available({ ...AGENT_CAPABILITIES.claudeCode, browser: true })).toStrictEqual(everyKind);
    expect(available({ ...AGENT_CAPABILITIES.reintersect, browser: true })).toHaveLength(6);
  });

  it("hides Browser tabs where embedded previews are switched off", () => {
    expect(
      panelTabKindAvailable("browser", { ...AGENT_CAPABILITIES.reintersect, browser: false }),
    ).toBe(false);
  });
});
