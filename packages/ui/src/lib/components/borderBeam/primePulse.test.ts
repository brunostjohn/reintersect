import { describe, expect, it } from "vitest";
import { primePulse } from "./primePulse";

const element = () => document.createElement("div");

describe("primePulse", () => {
  it("writes each oscillator at its point in the breathing cycle", () => {
    const target = element();
    primePulse(
      target,
      {
        oscillators: [
          { prop: "--width", a: 1, b: 2, period: 4, delay: 0, unit: "" },
          { prop: "--drift", a: -4, b: 4, period: 4, delay: 2, unit: "px" },
        ],
        hue: null,
      },
      2,
    );

    expect(target.style.getPropertyValue("--width")).toBe("2.0000");
    expect(target.style.getPropertyValue("--drift")).toBe("-4.00px");
  });

  it("swings an anchored hue either side of its anchor", () => {
    const target = element();
    const hue = { prop: "--hue", range: 70, period: 8, continuous: false };

    primePulse(target, { oscillators: [], hue }, 0);
    expect(target.style.getPropertyValue("--hue")).toBe("-70.00deg");

    primePulse(target, { oscillators: [], hue }, 4);
    expect(target.style.getPropertyValue("--hue")).toBe("70.00deg");
  });

  it("turns a continuous hue a full revolution per period", () => {
    const target = element();

    primePulse(
      target,
      { oscillators: [], hue: { prop: "--hue", range: 360, period: 8, continuous: true } },
      2,
    );

    expect(target.style.getPropertyValue("--hue")).toBe("90.00deg");
  });
});
