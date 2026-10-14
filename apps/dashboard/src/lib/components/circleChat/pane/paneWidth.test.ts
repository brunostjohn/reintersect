import { describe, expect, it } from "vitest";
import { PANEL_MAX_PERCENT, PANEL_MIN_PERCENT } from "$lib/preferences/conversationPanel.svelte";
import {
  circlePaneStorageKey,
  clampPaneSize,
  THREAD_PANE_DEFAULT_PERCENT,
  THREAD_PANE_MAX_WIDTH,
  THREAD_PANE_MIN_WIDTH,
  threadPaneDefaultSize,
} from "./paneWidth.svelte";

describe("circle pane width", () => {
  it("keeps the thread and About widths under their own per-user keys", () => {
    expect(circlePaneStorageKey("conversation", "user_kai")).toBe(
      "reintersect::preferences::circle-pane-width::v2::user_kai",
    );
    expect(circlePaneStorageKey("about", "user_kai")).toBe(
      "reintersect::preferences::circle-about-pane-width::user_kai",
    );
  });

  it("clamps the width to the panel bounds", () => {
    expect(clampPaneSize(10)).toBe(PANEL_MIN_PERCENT);
    expect(clampPaneSize(90)).toBe(PANEL_MAX_PERCENT);
    expect(clampPaneSize(42)).toBe(42);
  });

  it("opens a thread at 45% of the content width on an ordinary desktop", () => {
    expect(threadPaneDefaultSize(1180)).toBeCloseTo(THREAD_PANE_DEFAULT_PERCENT);
  });

  it("caps the default thread at a comfortable reading width on a wide screen", () => {
    const groupWidth = 2300;

    expect(threadPaneDefaultSize(groupWidth)).toBeCloseTo(
      (THREAD_PANE_MAX_WIDTH / groupWidth) * 100,
    );
  });

  it("keeps the default thread readable on a narrow desktop, within the panel bounds", () => {
    expect(threadPaneDefaultSize(880)).toBeCloseTo((THREAD_PANE_MIN_WIDTH / 880) * 100);
    expect(threadPaneDefaultSize(640)).toBe(PANEL_MAX_PERCENT);
  });

  it("falls back to 45% before the layout has a width", () => {
    expect(threadPaneDefaultSize(0)).toBe(THREAD_PANE_DEFAULT_PERCENT);
  });
});
