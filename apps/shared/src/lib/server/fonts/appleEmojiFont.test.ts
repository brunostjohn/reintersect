import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  AppleEmojiFontError,
  bitmapGlyphImage,
  readBitmapStrike,
  readGlyphNames,
  readSfntTables,
  writeBitmapStrikes,
  writeSfnt,
} from "./appleEmojiFont";
import { appleEmojiTestFont, fakePng } from "./appleEmojiFontFixture";

const NAMES = ["u1F680", "u1F469_u1F4BB.3", "u0031_u20E3"];

const tablesOf = (ppems: readonly number[]) =>
  readSfntTables(appleEmojiTestFont({ names: NAMES, ppems }));

const strikeOf = (ppems: readonly number[], minPpem: number) => {
  const tables = tablesOf(ppems);

  return readBitmapStrike(
    tables.get("CBLC") ?? new Uint8Array(),
    tables.get("CBDT") ?? new Uint8Array(),
    minPpem,
  );
};

const imagesOf = ({ ranges }: ReturnType<typeof strikeOf>) =>
  ranges.flatMap(({ imageFormat, records }) =>
    records.map((record) => Option.getOrNull(bitmapGlyphImage(record, imageFormat))),
  );

describe("sfnt tables", () => {
  it("round-trips every table through the table directory", () => {
    const tables = new Map([
      ["post", Uint8Array.of(1, 2, 3)],
      ["CBDT", Uint8Array.of(4, 5, 6, 7, 8)],
    ]);

    expect(readSfntTables(writeSfnt(tables))).toEqual(tables);
  });

  it.each([
    { case: "shorter than the sfnt header", length: 4 },
    { case: "cut off inside the table directory", length: 20 },
  ])("rejects a font $case", ({ length }) => {
    const font = writeSfnt(
      new Map([
        ["post", Uint8Array.of(1)],
        ["CBDT", Uint8Array.of(2)],
      ]),
    );

    expect(() => readSfntTables(font.subarray(0, length))).toThrow(
      expect.objectContaining({ _tag: "AppleEmojiFontError", table: "directory" }),
    );
  });

  it("names the table whose data runs past the end of the file", () => {
    const font = writeSfnt(new Map([["post", Uint8Array.of(1, 2, 3)]]));

    new DataView(font.buffer).setUint32(24, font.length);

    expect(() => readSfntTables(font)).toThrow(AppleEmojiFontError);
    expect(() => readSfntTables(font)).toThrow(
      expect.objectContaining({ table: "post", problem: "outOfBounds" }),
    );
    expect(() => readSfntTables(font)).toThrow(/post table runs past the end/u);
  });

  it("reads custom glyph names by glyph id, leaving .notdef unnamed", () => {
    const post = tablesOf([64]).get("post") ?? new Uint8Array();

    expect(readGlyphNames(post)).toEqual(["", ...NAMES]);
  });
});

describe("bitmap strikes", () => {
  it.each([
    { minPpem: 20, ppem: 32 },
    { minPpem: 60, ppem: 64 },
    { minPpem: 64, ppem: 64 },
    { minPpem: 65, ppem: 96 },
    { minPpem: 200, ppem: 96 },
  ])("picks the smallest strike of at least $minPpem ppem", ({ minPpem, ppem }) => {
    expect(strikeOf([96, 32, 64], minPpem).ppem).toBe(ppem);
  });

  it("reads the PNG of every glyph in the chosen strike", () => {
    expect(imagesOf(strikeOf([32, 64], 64))).toEqual([
      fakePng(1, 64),
      fakePng(2, 64),
      fakePng(3, 64),
    ]);
  });

  it("fails with the CBLC table named when the font has no strikes", () => {
    const { CBLC, CBDT } = writeBitmapStrikes([]);

    expect(() => readBitmapStrike(CBLC, CBDT, 60)).toThrow(
      expect.objectContaining({ _tag: "AppleEmojiFontError", table: "CBLC", problem: "empty" }),
    );
  });

  it("keeps every glyph image when rewritten as a single strike", () => {
    const strike = strikeOf([32, 64, 96], 60);
    const { CBLC, CBDT } = writeBitmapStrikes([strike]);
    const rewritten = readBitmapStrike(CBLC, CBDT, 1);

    expect(rewritten.ppem).toBe(64);
    expect(imagesOf(rewritten)).toEqual(imagesOf(strike));
  });
});

describe("bitmapGlyphImage", () => {
  const png = fakePng(9, 64);

  it.each([
    { imageFormat: 17, header: 5 },
    { imageFormat: 18, header: 8 },
    { imageFormat: 19, header: 0 },
  ])("reads the PNG after the metrics of image format $imageFormat", ({ imageFormat, header }) => {
    const record = new Uint8Array(header + 4 + png.length);

    new DataView(record.buffer).setUint32(header, png.length);
    record.set(png, header + 4);

    expect(Option.getOrNull(bitmapGlyphImage(record, imageFormat))).toEqual(png);
  });

  it("ignores image formats that don't carry PNGs and empty records", () => {
    expect(bitmapGlyphImage(Uint8Array.of(0, 0, 0, 0, 0, 0, 0, 0, 0), 1)).toEqual(Option.none());
    expect(bitmapGlyphImage(new Uint8Array(), 17)).toEqual(Option.none());
  });
});
