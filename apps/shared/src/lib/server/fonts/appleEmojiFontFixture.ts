import { Array } from "effect";
import { writeBitmapStrikes, writeSfnt } from "./appleEmojiFont";

const POST_HEADER_LENGTH = 32;

const STANDARD_GLYPH_NAME_COUNT = 258;

const SMALL_METRICS_LENGTH = 5;

const IMAGE_FORMAT_SMALL_METRICS_PNG = 17;

export const fakePng = (glyph: number, ppem: number) =>
  Uint8Array.of(0x89, 0x50, 0x4e, 0x47, glyph, ppem);

const postTable = (names: readonly string[]) => {
  const encoded = Array.map(names, (name) =>
    Uint8Array.of(name.length, ...Array.map(Array.fromIterable(name), (c) => c.charCodeAt(0))),
  );
  const header = POST_HEADER_LENGTH + 2 + (names.length + 1) * 2;
  const nameOffsets = Array.scan(encoded, header, (offset, name) => offset + name.length);
  const table = new Uint8Array(nameOffsets[encoded.length] ?? header);
  const data = new DataView(table.buffer);

  data.setUint32(0, 0x00_02_00_00);
  data.setUint16(POST_HEADER_LENGTH, names.length + 1);
  encoded.forEach((name, index) => {
    data.setUint16(POST_HEADER_LENGTH + 4 + index * 2, STANDARD_GLYPH_NAME_COUNT + index);
    table.set(name, nameOffsets[index] ?? header);
  });

  return table;
};

const sizeRecord = (ppem: number, glyphCount: number) => {
  const record = new Uint8Array(48);
  const data = new DataView(record.buffer);

  data.setUint16(40, 1);
  data.setUint16(42, glyphCount);
  data.setUint8(44, ppem);
  data.setUint8(45, ppem);
  data.setUint8(46, 32);

  return record;
};

const smallMetricsRecord = (png: Uint8Array) => {
  const record = new Uint8Array(SMALL_METRICS_LENGTH + 4 + png.length);

  new DataView(record.buffer).setUint32(SMALL_METRICS_LENGTH, png.length);
  record.set(png, SMALL_METRICS_LENGTH + 4);

  return record;
};

interface AppleEmojiTestFontOptions {
  readonly names: readonly string[];
  readonly ppems: readonly number[];
}

export const appleEmojiTestFont = ({ names, ppems }: AppleEmojiTestFontOptions) => {
  const { CBLC, CBDT } = writeBitmapStrikes(
    Array.map(ppems, (ppem) => ({
      ppem,
      sizeRecord: sizeRecord(ppem, names.length),
      ranges: [
        {
          firstGlyph: 1,
          imageFormat: IMAGE_FORMAT_SMALL_METRICS_PNG,
          records: Array.map(names, (_, index) => smallMetricsRecord(fakePng(index + 1, ppem))),
        },
      ],
    })),
  );

  return writeSfnt(
    new Map([
      ["post", postTable(names)],
      ["CBLC", CBLC],
      ["CBDT", CBDT],
    ]),
  );
};
