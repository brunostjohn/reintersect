/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import {
  formatTabBadge,
  isDestinationAvailable,
  pathMatches,
  TAB_MENU_ROUTE_READY,
} from "@/lib/tabBar/destinations";
import {
  TAB_BAR_ACCESSORY_GAP,
  TAB_BAR_ACCESSORY_HEIGHT,
  tabBarBottomOffset,
  tabBarClearance,
} from "@/lib/tabBar/geometry";

describe("tab bar geometry", () => {
  it("tucks the bar into the home indicator area and keeps a floor without one", () => {
    expect(tabBarBottomOffset(34)).toBe(22);
    expect(tabBarBottomOffset(0)).toBe(12);
  });

  it("clears the bar above the safe area, plus the accessory strip when shown", () => {
    const bare = tabBarClearance({ safeBottom: 34, accessory: false });
    const withAccessory = tabBarClearance({ safeBottom: 34, accessory: true });

    expect(bare).toBe(52);
    expect(withAccessory - bare).toBe(TAB_BAR_ACCESSORY_HEIGHT + TAB_BAR_ACCESSORY_GAP);
  });
});

describe("destinations", () => {
  it("caps badges at 99+ and hides zero", () => {
    expect(formatTabBadge(0)).toBeUndefined();
    expect(formatTabBadge(7)).toBe("7");
    expect(formatTabBadge(100)).toBe("99+");
  });

  it("shows menu destinations only once their screens exist and tabs always", () => {
    for (const key of ["allCircles", "allPeople", "drafts", "settings"] as const) {
      expect(isDestinationAvailable(key)).toBe(TAB_MENU_ROUTE_READY[key]);
    }
    expect(isDestinationAvailable("home")).toBe(true);
    expect(isDestinationAvailable("inbox")).toBe(true);
  });

  it("matches a path and its children only", () => {
    expect(pathMatches("/circle/frens", "/circle/frens")).toBe(true);
    expect(pathMatches("/circle/frens/settings", "/circle/frens")).toBe(true);
    expect(pathMatches("/circle/frenship", "/circle/frens")).toBe(false);
  });
});
