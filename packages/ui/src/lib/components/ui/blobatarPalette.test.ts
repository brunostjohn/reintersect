import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash";
import { describe, expect, it } from "vitest";
import { blobatarPalette } from "./blobatarPalette";

const channel = (hex: string, at: number) => {
  const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
  return value <= 0.040_45 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string) =>
  0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);

const contrastRatio = (a: string, b: string) =>
  (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);

const ids = ["agent-researcher", "agent-triage", "01JQ8ZK3M4N5P6Q7R8S9T0", "", "🦊"];

describe("blobatarPalette", () => {
  it.each(ids)("gives %j the colour facehash would give it", (id) => {
    expect(blobatarPalette(id).head).toBe(getColor(DEFAULT_COLORS, stringHash(id)));
  });

  it("inks the eyes in facehash's black", () => {
    expect(blobatarPalette("agent-researcher").eye).toBe("#000000");
  });

  it("returns the same palette for the same id", () => {
    expect(blobatarPalette("agent-triage")).toEqual(blobatarPalette("agent-triage"));
  });

  it.each([...DEFAULT_COLORS])("keeps the eye readable on %s", (head) => {
    expect(contrastRatio(head, blobatarPalette("agent-researcher").eye)).toBeGreaterThanOrEqual(
      4.5,
    );
  });
});
