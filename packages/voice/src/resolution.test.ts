import { describe, expect, it } from "vitest";
import {
  isHeldResolution,
  isNamedResolution,
  isProbableResolution,
  needsLabel,
} from "./resolution.ts";

describe("voice resolutions", () => {
  it("names auto, confirmed and labeled voices", () => {
    expect(
      [null, "pending", "auto", "confirmed", "labeled", "unknown"].map((value) =>
        isNamedResolution(value as Parameters<typeof isNamedResolution>[0]),
      ),
    ).toEqual([false, false, true, true, true, false]);
  });

  it("holds only confirmed and labeled voices", () => {
    expect(isHeldResolution("auto")).toBe(false);
    expect(isHeldResolution("confirmed")).toBe(true);
    expect(isHeldResolution("labeled")).toBe(true);
  });

  it("treats only an auto match as probable", () => {
    expect(isProbableResolution("auto")).toBe(true);
    expect(isProbableResolution("confirmed")).toBe(false);
    expect(isProbableResolution(null)).toBe(false);
  });

  it("asks for a label on pending and unknown voices", () => {
    expect(needsLabel("pending")).toBe(true);
    expect(needsLabel("unknown")).toBe(true);
    expect(needsLabel("auto")).toBe(false);
  });
});
