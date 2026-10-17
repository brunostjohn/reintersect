import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { reintersectAppIconContentTypeOf } from "./icon";

const ascii = (text: string) => Array.from(text, (letter) => letter.charCodeAt(0));

const ftyp = (major: string, compatible: ReadonlyArray<string>) => {
  const size = 16 + compatible.length * 4;

  return Uint8Array.from([
    0,
    0,
    0,
    size,
    ...ascii("ftyp"),
    ...ascii(major),
    0,
    0,
    0,
    0,
    ...compatible.flatMap(ascii),
  ]);
};

describe("reintersectAppIconContentTypeOf", () => {
  it.each([
    ["image/png", Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    ["image/jpeg", Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])],
    ["image/gif", Uint8Array.from(ascii("GIF89a"))],
    ["image/webp", Uint8Array.from([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBPVP8 ")])],
    ["image/avif", ftyp("avif", ["mif1"])],
    ["image/avif", ftyp("mif1", ["miaf", "avif"])],
  ])("recognizes %s from its leading bytes", (contentType, bytes) => {
    expect(reintersectAppIconContentTypeOf(bytes)).toStrictEqual(Option.some(contentType));
  });

  it.each([
    ["an SVG", Uint8Array.from(ascii("<svg xmlns='http://www.w3.org/2000/svg'/>"))],
    ["a HEIC photo", ftyp("heic", ["mif1"])],
    ["a truncated PNG", Uint8Array.from([0x89, 0x50, 0x4e])],
    ["an empty file", new Uint8Array()],
  ])("rejects %s", (_, bytes) => {
    expect(reintersectAppIconContentTypeOf(bytes)).toStrictEqual(Option.none());
  });
});
