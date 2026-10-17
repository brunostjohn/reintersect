/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { ImageRef } from "expo-image";
import type { MermaidRaster } from "./types";
import {
  knownMermaidHeight,
  MERMAID_CACHE_LIMIT,
  MERMAID_RASTER_PIXEL_BUDGET,
  peekMermaid,
  rememberMermaid,
  rememberMermaidRaster,
  touchMermaid,
} from "./mermaidCache";

const rasterOf = (pixels: number): MermaidRaster => ({
  image: { width: 1, height: pixels, scale: 1 } as unknown as ImageRef,
  width: 1,
  height: pixels,
  pixels,
});

const fill = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) =>
    rememberMermaid({ code: `${prefix} ${index}`, scheme: "dark", svg: "<svg/>", height: 80 }),
  );

describe("mermaid render cache", () => {
  it("hands back a diagram drawn in the same scheme only", () => {
    rememberMermaid({ code: "flowchart TD; A-->B", scheme: "light", svg: "<svg/>", height: 140 });

    expect(peekMermaid("flowchart TD; A-->B", "light")).toEqual({
      svg: "<svg/>",
      height: 140,
      raster: undefined,
    });
    expect(peekMermaid("flowchart TD; A-->B", "dark")).toBeUndefined();
  });

  it("reads a known height from either scheme for the size estimate", () => {
    rememberMermaid({ code: "graph LR; X-->Y", scheme: "dark", svg: "<svg/>", height: 96 });

    expect(knownMermaidHeight("graph LR; X-->Y")).toBe(96);
    expect(knownMermaidHeight("graph LR; never drawn")).toBeUndefined();
  });

  it("forgets the least recently used diagram past the limit", () => {
    rememberMermaid({ code: "kept", scheme: "dark", svg: "<svg id='kept'/>", height: 80 });
    fill("filler", MERMAID_CACHE_LIMIT - 1);
    touchMermaid("kept", "dark");
    rememberMermaid({ code: "one more", scheme: "dark", svg: "<svg/>", height: 80 });

    expect(peekMermaid("kept", "dark")).toBeDefined();
    expect(peekMermaid("filler 0", "dark")).toBeUndefined();
  });

  it("peeks without refreshing recency", () => {
    rememberMermaid({ code: "peeked", scheme: "dark", svg: "<svg/>", height: 80 });
    fill("peek filler", MERMAID_CACHE_LIMIT - 1);

    expect(peekMermaid("peeked", "dark")).toBeDefined();
    expect(knownMermaidHeight("peeked")).toBe(80);

    rememberMermaid({ code: "peek one more", scheme: "dark", svg: "<svg/>", height: 80 });

    expect(peekMermaid("peeked", "dark")).toBeUndefined();
  });
});

describe("mermaid raster snapshots", () => {
  it("misses until a raster is stored for the scheme, then hits", () => {
    const raster = rasterOf(10);

    rememberMermaid({ code: "sequenceDiagram; A->>B", scheme: "dark", svg: "<svg/>", height: 120 });

    expect(peekMermaid("sequenceDiagram; A->>B", "dark")?.raster).toBeUndefined();

    rememberMermaidRaster({ code: "sequenceDiagram; A->>B", scheme: "dark", raster });

    expect(peekMermaid("sequenceDiagram; A->>B", "dark")?.raster).toBe(raster);
    expect(peekMermaid("sequenceDiagram; A->>B", "light")).toBeUndefined();
  });

  it("keeps the raster when the same diagram reports its svg again", () => {
    const raster = rasterOf(10);

    rememberMermaid({ code: "graph TD; kept-raster", scheme: "light", svg: "<svg/>", height: 90 });
    rememberMermaidRaster({ code: "graph TD; kept-raster", scheme: "light", raster });
    rememberMermaid({ code: "graph TD; kept-raster", scheme: "light", svg: "<svg/>", height: 90 });

    expect(peekMermaid("graph TD; kept-raster", "light")?.raster).toBe(raster);
  });

  it("ignores a raster for a diagram it no longer holds", () => {
    rememberMermaidRaster({ code: "graph TD; gone", scheme: "dark", raster: rasterOf(10) });

    expect(peekMermaid("graph TD; gone", "dark")).toBeUndefined();
  });

  it("drops the oldest rasters past the pixel budget and keeps their svg and height", () => {
    const share = Math.ceil(MERMAID_RASTER_PIXEL_BUDGET * 0.6);
    const newer = rasterOf(share);

    rememberMermaid({ code: "graph TD; older", scheme: "dark", svg: "<svg/>", height: 200 });
    rememberMermaidRaster({ code: "graph TD; older", scheme: "dark", raster: rasterOf(share) });
    rememberMermaid({ code: "graph TD; newer", scheme: "dark", svg: "<svg/>", height: 210 });
    rememberMermaidRaster({ code: "graph TD; newer", scheme: "dark", raster: newer });

    expect(peekMermaid("graph TD; older", "dark")).toEqual({
      svg: "<svg/>",
      height: 200,
      raster: undefined,
    });
    expect(peekMermaid("graph TD; newer", "dark")?.raster).toBe(newer);
  });
});
