import { Either, Encoding } from "effect";
import { describe, expect, it } from "vitest";
import { facehashImage } from "./facehashImage";

const DATA_URI_PREFIX = "data:image/svg+xml;base64,";

const svgOf = (dataUri: string) =>
  Either.getOrThrow(Encoding.decodeBase64String(dataUri.slice(DATA_URI_PREFIX.length)));

describe("facehashImage", () => {
  it("draws the product's face on its colour as a standalone SVG", () => {
    const image = facehashImage({ face: "round", color: "#3b82f6", tilt: { x: 0, y: 0 } });
    const svg = svgOf(image);

    expect(image.startsWith(DATA_URI_PREFIX)).toBe(true);
    expect(svg).toContain('<rect width="100" height="100" fill="#3b82f6"/>');
    expect(svg).toContain('viewBox="0 0 63 15"');
    expect(svg).toContain('x="20" y="21" width="60" height="24"');
    expect(svg).not.toMatch(/<title>|<!--/u);
  });

  it("turns the face with its tilt", () => {
    const svg = svgOf(facehashImage({ face: "cross", color: "#f59e0b", tilt: { x: 5, y: -5 } }));

    expect(svg).toContain('viewBox="0 0 71 23"');
    expect(svg).toContain('x="25" y="16"');
  });
});
