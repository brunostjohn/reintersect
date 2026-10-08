import { stringHash } from "@reintersect/facehash/core";
import { describe, expect, it } from "vitest";
import {
  buildFacehashSvg,
  FACEHASH_SIZE,
  renderFacehashPng,
  sanitizeInitials,
} from "#facehash/facehash";

const BLUE = "#3b82f6";
const CROSS_FACE_PATH_START = "M11.5 0C12.9411";

describe("sanitizeInitials", () => {
  it("uppercases and keeps only ASCII letters/digits", () => {
    expect(sanitizeInitials("bj")).toBe("BJ");
    expect(sanitizeInitials("b j")).toBe("BJ");
    expect(sanitizeInitials("b.j!")).toBe("BJ");
    expect(sanitizeInitials("4x")).toBe("4X");
  });

  it("caps at two characters", () => {
    expect(sanitizeInitials("bruno")).toBe("BR");
  });

  it("normalizes empty-ish input to an empty string", () => {
    expect(sanitizeInitials(undefined)).toBe("");
    expect(sanitizeInitials("")).toBe("");
    expect(sanitizeInitials("@! .")).toBe("");
  });

  it("strips SVG-meaningful characters entirely", () => {
    expect(sanitizeInitials('"><script>')).toBe("SC");
  });
});

describe("buildFacehashSvg", () => {
  it("is deterministic for the same (id, initials) pair", () => {
    expect(buildFacehashSvg({ id: "member-1", initials: "BJ" })).toBe(
      buildFacehashSvg({ id: "member-1", initials: "BJ" }),
    );
  });

  it("selects color and face from the id hash", () => {
    expect(stringHash("a")).toBe(97);

    const svg = buildFacehashSvg({ id: "a" });
    expect(svg).toContain(`fill="${BLUE}"`);
    expect(svg).toContain(CROSS_FACE_PATH_START);
  });

  it("differs between ids that hash to different buckets", () => {
    expect(buildFacehashSvg({ id: "a" })).not.toBe(buildFacehashSvg({ id: "b" }));
  });

  it("renders sanitized initials and omits <text> without them", () => {
    expect(buildFacehashSvg({ id: "member-1", initials: "b.j" })).toContain(">BJ</text>");
    expect(buildFacehashSvg({ id: "member-1" })).not.toContain("<text");
    expect(buildFacehashSvg({ id: "member-1", initials: "@!" })).not.toContain("<text");
  });

  it("declares the fixed 256x256 raster size", () => {
    const svg = buildFacehashSvg({ id: "member-1" });
    expect(svg).toContain(`width="${FACEHASH_SIZE}" height="${FACEHASH_SIZE}"`);
  });
});

describe("renderFacehashPng", () => {
  const readUint32 = (bytes: Uint8Array, offset: number) =>
    new DataView(bytes.buffer, bytes.byteOffset + offset).getUint32(0);

  it("produces a 256x256 PNG", () => {
    const png = renderFacehashPng({ id: "member-1", initials: "BJ" });

    expect([...png.slice(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(readUint32(png, 16)).toBe(FACEHASH_SIZE);
    expect(readUint32(png, 20)).toBe(FACEHASH_SIZE);
  });

  it("is byte-deterministic for the same inputs", () => {
    const first = renderFacehashPng({ id: "member-1", initials: "BJ" });
    const second = renderFacehashPng({ id: "member-1", initials: "BJ" });

    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(true);
  });
});
