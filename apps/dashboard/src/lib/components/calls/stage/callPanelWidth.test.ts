import { describe, expect, it } from "vitest";
import { PANEL_DEFAULT_SIZE } from "$lib/components/calls/panel/panelSizing";
import { callPanelWidthStorageKey, clampCallPanelSize } from "./callPanelWidth.svelte";

describe("call panel width", () => {
  it("keeps its own per-user key", () => {
    expect(callPanelWidthStorageKey("user_kai")).toBe(
      "reintersect::preferences::call-panel-width::user_kai",
    );
    expect(callPanelWidthStorageKey("user_ana")).not.toBe(callPanelWidthStorageKey("user_kai"));
  });

  it("keeps a usable width and falls back on bad values", () => {
    expect(clampCallPanelSize(33)).toBe(33);
    expect(clampCallPanelSize(12.5)).toBe(12.5);
    expect(clampCallPanelSize(140)).toBe(100);
    expect(clampCallPanelSize(0)).toBe(PANEL_DEFAULT_SIZE);
    expect(clampCallPanelSize(-4)).toBe(PANEL_DEFAULT_SIZE);
    expect(clampCallPanelSize(Number.NaN)).toBe(PANEL_DEFAULT_SIZE);
    expect(clampCallPanelSize(Number.POSITIVE_INFINITY)).toBe(PANEL_DEFAULT_SIZE);
  });
});
