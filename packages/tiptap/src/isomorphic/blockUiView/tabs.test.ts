import { describe, expect, it } from "vitest";
import { tabsOverflow } from "./tabs.ts";

const WIDTHS = [80, 80, 80, 80, 80, 80];

const MORE = 60;

describe("tabsOverflow", () => {
  it("shows every tab when they all fit", () => {
    expect(
      tabsOverflow({ widths: WIDTHS, available: 480, selected: 0, moreWidth: MORE }),
    ).toStrictEqual({ visible: [0, 1, 2, 3, 4, 5], overflow: [] });
  });

  it("moves the last tabs into More, leaving room for the More trigger", () => {
    expect(
      tabsOverflow({ widths: WIDTHS, available: 320, selected: 1, moreWidth: MORE }),
    ).toStrictEqual({ visible: [0, 1, 2], overflow: [3, 4, 5] });
  });

  it("keeps the selected tab visible in place of the last tab that fit", () => {
    expect(
      tabsOverflow({ widths: WIDTHS, available: 320, selected: 5, moreWidth: MORE }),
    ).toStrictEqual({ visible: [0, 1, 5], overflow: [2, 3, 4] });
  });

  it("gives up more tabs when the selected tab is wider than the one it replaces", () => {
    expect(
      tabsOverflow({ widths: [80, 80, 80, 80, 200], available: 320, selected: 4, moreWidth: MORE }),
    ).toStrictEqual({ visible: [4], overflow: [0, 1, 2, 3] });
  });

  it("keeps the selected tab even when nothing else fits", () => {
    expect(
      tabsOverflow({ widths: WIDTHS, available: 100, selected: 3, moreWidth: MORE }),
    ).toStrictEqual({ visible: [3], overflow: [0, 1, 2, 4, 5] });
  });
});
