import { describe, expect, it } from "vitest";
import {
  PANEL_FLOOR_PX,
  panelConstraints,
  panelContentWidth,
  panelOpenSize,
  stageWidthSlack,
} from "./panelSizing";

describe("panelConstraints", () => {
  it("keeps the pixel floor as the minimum percentage on a wide group", () => {
    expect(panelConstraints(1600)).toEqual({ panelMin: 20, panelMax: 40, stageMin: 55 });
  });

  it("rounds the floor percentage up so the pane never lands under the floor", () => {
    const { panelMin } = panelConstraints(3000);

    expect((panelMin / 100) * 3000).toBeGreaterThanOrEqual(PANEL_FLOOR_PX);
  });

  it("lifts the maximum and lowers the stage minimum when the floor outgrows them", () => {
    expect(panelConstraints(700)).toEqual({ panelMin: 45.72, panelMax: 45.72, stageMin: 54.28 });
  });

  it("falls back to a percentage minimum before the group is measured", () => {
    expect(panelConstraints(0)).toEqual({ panelMin: 18, panelMax: 40, stageMin: 55 });
  });
});

describe("panelOpenSize", () => {
  it("clamps a remembered size into the current constraints", () => {
    const constraints = panelConstraints(1000);

    expect(panelOpenSize(26, constraints)).toBe(32);
    expect(panelOpenSize(35, constraints)).toBe(35);
    expect(panelOpenSize(60, constraints)).toBe(40);
  });
});

describe("panelContentWidth", () => {
  it("matches the open pane width in pixels", () => {
    expect(panelContentWidth(1600, 30)).toBe(480);
  });

  it("never drops below the floor", () => {
    expect(panelContentWidth(1000, 20)).toBe(PANEL_FLOOR_PX);
  });
});

describe("stageWidthSlack", () => {
  it("reports how far the stage still has to travel while the panel opens", () => {
    expect(stageWidthSlack({ groupWidth: 1001, panelSize: 30, stageWidth: 1000 })).toBe(-300);
  });

  it("reports the growth still owed while the panel closes", () => {
    expect(stageWidthSlack({ groupWidth: 1001, panelSize: 0, stageWidth: 700 })).toBe(300);
  });

  it("treats subpixel rounding at rest as settled", () => {
    expect(stageWidthSlack({ groupWidth: 1001, panelSize: 30, stageWidth: 701 })).toBe(0);
  });

  it("stays at rest before anything is measured", () => {
    expect(stageWidthSlack({ groupWidth: 0, panelSize: 30, stageWidth: 0 })).toBe(0);
  });
});
