import type { LinkIconCandidate } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { faviconCandidateUrls, isFaviconFresh, isSvg, pngFromIco } from "./favicon";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const pngBytes = (label: string) =>
  Uint8Array.from([...PNG_SIGNATURE, ...new TextEncoder().encode(label)]);

const bmpBytes = (label: string) =>
  Uint8Array.from([0x28, 0, 0, 0, ...new TextEncoder().encode(label)]);

interface IcoEntry {
  readonly width: number;
  readonly image: Uint8Array;
}

const icoOf = (entries: ReadonlyArray<IcoEntry>) => {
  const headerBytes = 6 + entries.length * 16;
  const total = entries.reduce((sum, { image }) => sum + image.byteLength, headerBytes);
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);

  view.setUint16(2, 1, true);
  view.setUint16(4, entries.length, true);

  entries.reduce((offset, { image, width }, index) => {
    const entry = 6 + index * 16;

    view.setUint8(entry, width >= 256 ? 0 : width);
    view.setUint8(entry + 1, width >= 256 ? 0 : width);
    view.setUint32(entry + 8, image.byteLength, true);
    view.setUint32(entry + 12, offset, true);
    bytes.set(image, offset);

    return offset + image.byteLength;
  }, headerBytes);

  return bytes;
};

const decoded = (bytes: Uint8Array) => new TextDecoder().decode(bytes.subarray(8));

describe("faviconCandidateUrls", () => {
  it("orders apple touch icons, PNG icons largest first under the cap, SVG icons, then the origin icon", () => {
    const candidates: ReadonlyArray<LinkIconCandidate> = [
      { href: "https://example.com/small.png", rel: "icon", sizes: "16x16", type: "image/png" },
      { href: "https://example.com/huge.png", rel: "icon", sizes: "512x512", type: "image/png" },
      { href: "https://example.com/icon.svg", rel: "icon", type: "image/svg+xml" },
      { href: "https://example.com/apple.png", rel: "apple-touch-icon", sizes: "180x180" },
      { href: "https://example.com/mid.png", rel: "icon", sizes: "64x64" },
      { href: "https://example.com/legacy.ico", rel: "shortcut icon" },
      { href: "https://example.com/unsized.png", rel: "icon" },
    ];

    expect(faviconCandidateUrls(candidates, "https://example.com/blog/post")).toEqual([
      "https://example.com/apple.png",
      "https://example.com/mid.png",
      "https://example.com/small.png",
      "https://example.com/unsized.png",
      "https://example.com/icon.svg",
      "https://example.com/favicon.ico",
    ]);
  });

  it("falls back to the origin icon when the page declares none", () => {
    expect(faviconCandidateUrls([], "https://docs.example.com/a/b?c=d")).toEqual([
      "https://docs.example.com/favicon.ico",
    ]);
  });
});

describe("pngFromIco", () => {
  it("extracts the largest embedded PNG and skips bitmap entries", () => {
    const ico = icoOf([
      { width: 16, image: pngBytes("img:16x16") },
      { width: 256, image: bmpBytes("bitmap") },
      { width: 48, image: pngBytes("img:48x48") },
    ]);

    expect(Option.map(pngFromIco(ico), decoded)).toEqual(Option.some("img:48x48"));
  });

  it("returns nothing for an icon with only bitmap entries", () => {
    expect(pngFromIco(icoOf([{ width: 32, image: bmpBytes("bitmap") }]))).toEqual(Option.none());
  });

  it("returns nothing for bytes that are not an icon", () => {
    expect(pngFromIco(pngBytes("img:32x32"))).toEqual(Option.none());
    expect(pngFromIco(new Uint8Array([0, 0, 1]))).toEqual(Option.none());
  });

  it("ignores entries that point past the end of the file", () => {
    const ico = icoOf([{ width: 32, image: pngBytes("img:32x32") }]);
    const truncated = ico.subarray(0, ico.byteLength - 4);

    expect(pngFromIco(truncated)).toEqual(Option.none());
  });
});

describe("isSvg", () => {
  const svg = (text: string) => new TextEncoder().encode(text);

  it("accepts the SVG media type and sniffs an SVG served as XML", () => {
    expect(isSvg(svg("<svg xmlns='http://www.w3.org/2000/svg'/>"), "image/svg+xml")).toBe(true);
    expect(
      isSvg(svg('\uFEFF<?xml version="1.0"?>\n<svg viewBox="0 0 16 16"></svg>'), "text/xml"),
    ).toBe(true);
    expect(isSvg(svg("<!DOCTYPE svg><svg></svg>"), "application/octet-stream")).toBe(true);
  });

  it("rejects raster bytes and markup that only mentions svg", () => {
    expect(isSvg(pngBytes("img:16x16"), "image/png")).toBe(false);
    expect(isSvg(svg("<html><body><svg></svg></body></html>"), "text/html")).toBe(false);
  });
});

describe("isFaviconFresh", () => {
  const now = new Date("2026-09-25T12:00:00.000Z");
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000);

  it("keeps a stored icon for thirty days", () => {
    expect(isFaviconFresh({ fetchedAt: ago(24 * 10), failure: null, attempts: 0 }, now)).toBe(true);
    expect(isFaviconFresh({ fetchedAt: ago(24 * 31), failure: null, attempts: 0 }, now)).toBe(
      false,
    );
    expect(isFaviconFresh({ fetchedAt: null, failure: null, attempts: 0 }, now)).toBe(false);
  });

  it("retries a failed icon after an hour until the attempts run out", () => {
    expect(isFaviconFresh({ fetchedAt: ago(0.5), failure: "not_found", attempts: 1 }, now)).toBe(
      true,
    );
    expect(isFaviconFresh({ fetchedAt: ago(2), failure: "not_found", attempts: 1 }, now)).toBe(
      false,
    );
    expect(isFaviconFresh({ fetchedAt: ago(24 * 10), failure: "timeout", attempts: 4 }, now)).toBe(
      true,
    );
  });
});
