import { describe, expect, it } from "vitest";
import { faceMask } from "./faceMask";

describe("faceMask", () => {
  it("leaves the last item whole, clipped to its own circle", () => {
    expect(faceMask({ size: "xs", covered: false })).toBe("linear-gradient(#000, #000)");
  });

  it("cuts a gap where the next face or the count sits on top", () => {
    expect(faceMask({ size: "xs", covered: true })).toBe(
      "radial-gradient(circle at 18px 8px, transparent 9.5px, #000 10px)",
    );
    expect(faceMask({ size: "sm", covered: true })).toBe(
      "radial-gradient(circle at 22px 10px, transparent 12px, #000 12.5px)",
    );
  });
});
