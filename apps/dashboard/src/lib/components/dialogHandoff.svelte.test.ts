import { beforeEach, describe, expect, it, vi } from "vitest";
import { composerState } from "$lib/components/composer/composerState.svelte";
import { dialogHandoff } from "$lib/components/dialogHandoff.svelte";
import { paletteState } from "$lib/components/palette/paletteState.svelte";

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

describe("dialogHandoff", () => {
  beforeEach(() => {
    dialogHandoff.settle();
    paletteState.close();
    composerState.open = false;
  });

  it("swaps the composer for the palette and brings the composer back after the palette closes", () => {
    composerState.openFrom({ entrypoint: "circle_post_box" });

    expect(dialogHandoff.openPaletteFromComposer()).toBe(true);
    expect(composerState.open).toBe(false);
    expect(paletteState.open).toBe(true);

    paletteState.close();
    dialogHandoff.resume();

    expect(composerState.open).toBe(true);
    expect(paletteState.open).toBe(false);
  });

  it("does nothing when the composer is closed", () => {
    expect(dialogHandoff.openPaletteFromComposer()).toBe(false);
    expect(paletteState.open).toBe(false);
  });

  it("leaves the composer closed once something was opened from the palette", () => {
    composerState.openFrom({ entrypoint: "circle_post_box" });
    dialogHandoff.openPaletteFromComposer();
    dialogHandoff.settle();
    paletteState.close();
    dialogHandoff.resume();

    expect(composerState.open).toBe(false);
  });

  it("keeps the palette query while the composer is open and restores it after a dismissal", () => {
    paletteState.openFrom({ entrypoint: "sidebar" });
    paletteState.query = "roadmap";

    dialogHandoff.openComposerFromPalette({ circleId: "circle-1" });

    expect(paletteState.open).toBe(false);
    expect(composerState.open).toBe(true);

    composerState.open = false;
    dialogHandoff.resume();

    expect(paletteState.open).toBe(true);
    expect(paletteState.query).toBe("roadmap");
  });

  it("does not bring the palette back after the composer posted", () => {
    paletteState.openFrom({ entrypoint: "sidebar" });
    dialogHandoff.openComposerFromPalette({ circleId: "circle-1" });
    dialogHandoff.settle();
    composerState.open = false;
    dialogHandoff.resume();

    expect(paletteState.open).toBe(false);
  });

  it("waits while either dialog is still open", () => {
    paletteState.openFrom({ entrypoint: "sidebar" });
    dialogHandoff.openComposerFromPalette({ circleId: "circle-1" });
    dialogHandoff.resume();

    expect(composerState.open).toBe(true);
    expect(paletteState.open).toBe(false);

    composerState.open = false;
    dialogHandoff.resume();

    expect(paletteState.open).toBe(true);
  });

  it("closes the palette when the composer refuses to close for it", () => {
    composerState.openFrom({ entrypoint: "circle_post_box" });
    dialogHandoff.openPaletteFromComposer();
    composerState.open = true;
    dialogHandoff.resume();

    expect(paletteState.open).toBe(false);
    expect(composerState.open).toBe(true);

    composerState.open = false;
    dialogHandoff.resume();

    expect(paletteState.open).toBe(false);
  });
});
