import { describe, expect, it } from "vitest";
import {
  clampImportWindow,
  FREE_IMPORT_WINDOW_DAYS,
  importWindowAllowed,
  importWindowForPlan,
} from "./importWindows";

describe("importWindowForPlan", () => {
  it("offers only the free window without a paid plan", () => {
    expect(importWindowForPlan(false)).toStrictEqual([FREE_IMPORT_WINDOW_DAYS]);
    expect(importWindowForPlan(true)).toStrictEqual([30, 90, 365]);
  });
});

describe("importWindowAllowed", () => {
  it("allows the free window on either plan and the wider ones only when paid", () => {
    expect(importWindowAllowed({ days: 30, paid: false })).toBe(true);
    expect(importWindowAllowed({ days: 90, paid: false })).toBe(false);
    expect(importWindowAllowed({ days: 365, paid: false })).toBe(false);
    expect(importWindowAllowed({ days: 365, paid: true })).toBe(true);
  });

  it("rejects a window that is not one of the three", () => {
    expect(importWindowAllowed({ days: 180, paid: true })).toBe(false);
  });
});

describe("clampImportWindow", () => {
  it("keeps an allowed window and falls back to the free one otherwise", () => {
    expect(clampImportWindow({ days: 365, paid: true })).toBe(365);
    expect(clampImportWindow({ days: 90, paid: false })).toBe(FREE_IMPORT_WINDOW_DAYS);
    expect(clampImportWindow({ days: 30, paid: false })).toBe(30);
  });
});
