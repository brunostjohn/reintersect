/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import {
  restTabSlot,
  TAB_ROW_INSET,
  tabCapsuleTrack,
  tabSlotAt,
  tabSlotWidth,
} from "@/components/tabBar/tabSlotGeometry";

const ROW = { slotWidth: 72, slots: 4 };

describe("tabSlotWidth", () => {
  it("splits the row inside its inset evenly between the slots", () => {
    expect(tabSlotWidth({ width: 300, slots: 4 })).toBe(72);
  });

  it("is zero before the row has slots", () => {
    expect(tabSlotWidth({ width: 300, slots: 0 })).toBe(0);
  });
});

describe("tabSlotAt", () => {
  it("maps a finger x to the slot under it", () => {
    expect(tabSlotAt({ ...ROW, x: TAB_ROW_INSET + 10 })).toBe(0);
    expect(tabSlotAt({ ...ROW, x: TAB_ROW_INSET + 72 * 2 + 1 })).toBe(2);
    expect(tabSlotAt({ ...ROW, x: TAB_ROW_INSET + 72 * 4 - 1 })).toBe(3);
  });

  it("clamps a finger past either end to the nearest slot", () => {
    expect(tabSlotAt({ ...ROW, x: -40 })).toBe(0);
    expect(tabSlotAt({ ...ROW, x: 900 })).toBe(3);
  });

  it("finds no slot before the row is measured", () => {
    expect(tabSlotAt({ x: 40, slotWidth: 0, slots: 4 })).toBe(-1);
  });
});

describe("tabCapsuleTrack", () => {
  it("centres the capsule on the finger, in slot units", () => {
    expect(tabCapsuleTrack({ ...ROW, x: TAB_ROW_INSET + 36 })).toBe(0);
    expect(tabCapsuleTrack({ ...ROW, x: TAB_ROW_INSET + 72 + 36 })).toBe(1);
    expect(tabCapsuleTrack({ ...ROW, x: TAB_ROW_INSET + 72 * 1.75 })).toBe(1.25);
  });

  it("keeps the capsule inside the row", () => {
    expect(tabCapsuleTrack({ ...ROW, x: 0 })).toBe(0);
    expect(tabCapsuleTrack({ ...ROW, x: 900 })).toBe(3);
  });
});

describe("restTabSlot", () => {
  const bar = ["home", "inbox", "agents"] as const;

  it("rests on the current tab", () => {
    expect(restTabSlot({ bar, currentId: "inbox", open: false })).toBe(1);
  });

  it("rests on the handle while the menu is open", () => {
    expect(restTabSlot({ bar, currentId: "inbox", open: true })).toBe(3);
  });

  it("hides when the current destination is not in the bar", () => {
    expect(restTabSlot({ bar, currentId: "settings", open: false })).toBe(-1);
    expect(restTabSlot({ bar, currentId: undefined, open: false })).toBe(-1);
  });
});
