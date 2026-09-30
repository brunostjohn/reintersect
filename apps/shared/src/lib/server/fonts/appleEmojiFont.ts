// i18n-ignore-file: binary font parser, its error messages are never shown to people
import { Array, Option, Order, Schema } from "effect";

export interface BitmapGlyphRange {
  readonly firstGlyph: number;
  readonly imageFormat: number;
  readonly records: readonly Uint8Array[];
}

export interface BitmapStrike {
  readonly ppem: number;
  readonly sizeRecord: Uint8Array;
  readonly ranges: readonly BitmapGlyphRange[];
}

const FONT_PROBLEMS = {
  missing: (table: string) => `The emoji font has no ${table} table`,
  outOfBounds: (table: string) => `The emoji font's ${table} table runs past the end of the file`,
  empty: (table: string) => `The emoji font's ${table} table has no bitmap strikes`,
};

export class AppleEmojiFontError extends Schema.TaggedError<AppleEmojiFontError>()(
  "AppleEmojiFontError",
  { table: Schema.String, problem: Schema.Literal("missing", "outOfBounds", "empty") },
) {
  get message() {
    return FONT_PROBLEMS[this.problem](this.table);
  }
}

const SFNT_VERSION = 0x00_01_00_00;

const SFNT_HEADER_LENGTH = 12;

const BITMAP_TABLE_VERSION = 0x00_03_00_00;

const POST_VERSION_2 = 0x00_02_00_00;

const STANDARD_GLYPH_NAME_COUNT = 258;

const TABLE_RECORD_LENGTH = 16;

const SIZE_RECORD_LENGTH = 48;

const CBLC_HEADER_LENGTH = 8;

const CBDT_HEADER_LENGTH = 4;

const INDEX_ENTRY_LENGTH = 8;

const INDEX_SUBTABLE_HEADER_LENGTH = 8;

const IMAGE_DATA_START: Readonly<Record<number, number>> = { 17: 5, 18: 8, 19: 0 };

const viewOf = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

// biome-ignore lint/suspicious/noBitwiseOperators: sfnt tables are padded to 4-byte boundaries
const align4 = (length: number) => (length + 3) & ~3;

const latin1 = (bytes: Uint8Array) => String.fromCharCode(...bytes);

const times = <A>(count: number, f: (index: number) => A) =>
  globalThis.Array.from({ length: count }, (_, index) => f(index));

const outOfBounds = (table: string) => new AppleEmojiFontError({ table, problem: "outOfBounds" });

export const readSfntTables = (bytes: Uint8Array) => {
  if (bytes.length < SFNT_HEADER_LENGTH) throw outOfBounds("directory");

  const data = viewOf(bytes);
  const tableCount = data.getUint16(4);

  if (SFNT_HEADER_LENGTH + tableCount * TABLE_RECORD_LENGTH > bytes.length) {
    throw outOfBounds("directory");
  }

  return new Map(
    times(tableCount, (index) => {
      const record = SFNT_HEADER_LENGTH + index * TABLE_RECORD_LENGTH;
      const tag = latin1(bytes.subarray(record, record + 4));
      const offset = data.getUint32(record + 8);
      const end = offset + data.getUint32(record + 12);

      if (end > bytes.length) throw outOfBounds(tag);

      return [tag, bytes.subarray(offset, end)] as const;
    }),
  );
};

const tableChecksum = (table: Uint8Array) => {
  const padded = new Uint8Array(align4(table.length));

  padded.set(table);

  const data = viewOf(padded);

  return Array.reduce(
    times(padded.length / 4, (word) => data.getUint32(word * 4)),
    0,
    // biome-ignore lint/suspicious/noBitwiseOperators: sfnt checksums are unsigned 32-bit sums
    (sum, word) => (sum + word) >>> 0,
  );
};

export const writeSfnt = (tables: ReadonlyMap<string, Uint8Array>) => {
  const entries = Array.sort(
    Array.fromIterable(tables),
    Order.mapInput(Order.string, ([tag]: readonly [string, Uint8Array]) => tag),
  );
  const offsets = Array.scan(
    entries,
    SFNT_HEADER_LENGTH + entries.length * TABLE_RECORD_LENGTH,
    (offset, [, table]) => offset + align4(table.length),
  );
  const bytes = new Uint8Array(offsets[entries.length] ?? 0);
  const data = viewOf(bytes);
  const log2 = Math.floor(Math.log2(entries.length));

  data.setUint32(0, SFNT_VERSION);
  data.setUint16(4, entries.length);
  data.setUint16(6, TABLE_RECORD_LENGTH * 2 ** log2);
  data.setUint16(8, log2);
  data.setUint16(10, (entries.length - 2 ** log2) * TABLE_RECORD_LENGTH);
  entries.forEach(([tag, table], index) => {
    const record = SFNT_HEADER_LENGTH + index * TABLE_RECORD_LENGTH;
    const offset = offsets[index] ?? 0;

    bytes.set(
      Array.map(Array.fromIterable(tag), (character) => character.charCodeAt(0)),
      record,
    );
    data.setUint32(record + 4, tableChecksum(table));
    data.setUint32(record + 8, offset);
    data.setUint32(record + 12, table.length);
    bytes.set(table, offset);
  });

  return bytes;
};

const pascalStrings = (bytes: Uint8Array) =>
  Array.unfold(0, (offset) => {
    const length = bytes[offset];

    if (offset >= bytes.length || length === undefined) return Option.none();

    const end = offset + 1 + length;

    return Option.some([latin1(bytes.subarray(offset + 1, end)), end] as const);
  });

export const readGlyphNames = (post: Uint8Array) => {
  const data = viewOf(post);

  if (data.getUint32(0) !== POST_VERSION_2) return [];

  const glyphCount = data.getUint16(32);
  const names = pascalStrings(post.subarray(34 + glyphCount * 2));

  return times(glyphCount, (glyph) => {
    const index = data.getUint16(34 + glyph * 2);

    return index < STANDARD_GLYPH_NAME_COUNT
      ? ""
      : (names[index - STANDARD_GLYPH_NAME_COUNT] ?? "");
  });
};

const indexOffsetReader = (data: DataView, subtable: number) => {
  const indexFormat = data.getUint16(subtable);

  if (indexFormat === 1) {
    return Option.some((glyph: number) => data.getUint32(subtable + 8 + glyph * 4));
  }
  if (indexFormat === 3) {
    return Option.some((glyph: number) => data.getUint16(subtable + 8 + glyph * 2));
  }

  return Option.none();
};

interface GlyphRangeOptions {
  readonly cblc: Uint8Array;
  readonly cbdt: Uint8Array;
  readonly arrayOffset: number;
  readonly entry: number;
}

const readGlyphRange = ({ cblc, cbdt, arrayOffset, entry }: GlyphRangeOptions) => {
  const data = viewOf(cblc);
  const firstGlyph = data.getUint16(entry);
  const glyphCount = data.getUint16(entry + 2) - firstGlyph + 1;
  const subtable = arrayOffset + data.getUint32(entry + 4);
  const imageDataOffset = data.getUint32(subtable + 4);

  return Option.map(indexOffsetReader(data, subtable), (offsetOf) => ({
    firstGlyph,
    imageFormat: data.getUint16(subtable + 2),
    records: times(glyphCount, (glyph) =>
      cbdt.subarray(imageDataOffset + offsetOf(glyph), imageDataOffset + offsetOf(glyph + 1)),
    ),
  }));
};

export const readBitmapStrike = (cblc: Uint8Array, cbdt: Uint8Array, minPpem: number) => {
  const data = viewOf(cblc);
  const strikes = Array.sort(
    times(data.getUint32(4), (index) => {
      const record = CBLC_HEADER_LENGTH + index * SIZE_RECORD_LENGTH;

      return { record, ppem: data.getUint8(record + 45) };
    }),
    Order.mapInput(Order.number, ({ ppem }: { readonly ppem: number }) => ppem),
  );
  const { record, ppem } = Option.getOrThrowWith(
    Option.orElse(
      Array.findFirst(strikes, (strike) => strike.ppem >= minPpem),
      () => Array.last(strikes),
    ),
    () => new AppleEmojiFontError({ table: "CBLC", problem: "empty" }),
  );
  const arrayOffset = data.getUint32(record);

  return {
    ppem,
    sizeRecord: cblc.slice(record, record + SIZE_RECORD_LENGTH),
    ranges: Array.filterMap(
      times(data.getUint32(record + 8), (index) => arrayOffset + index * INDEX_ENTRY_LENGTH),
      (entry) => readGlyphRange({ cblc, cbdt, arrayOffset, entry }),
    ),
  } satisfies BitmapStrike;
};

const recordsLength = ({ records }: BitmapGlyphRange) =>
  Array.reduce(records, 0, (length, record) => length + record.length);

const subtableLength = ({ records }: BitmapGlyphRange) =>
  INDEX_SUBTABLE_HEADER_LENGTH + (records.length + 1) * 4;

const strikeIndexLength = ({ ranges }: BitmapStrike) =>
  Array.reduce(
    ranges,
    ranges.length * INDEX_ENTRY_LENGTH,
    (length, range) => length + subtableLength(range),
  );

const glyphOffsets = ({ records }: BitmapGlyphRange) =>
  Array.scan(records, 0, (offset, record) => offset + record.length);

interface StrikeIndexOptions {
  readonly cblc: Uint8Array;
  readonly strike: BitmapStrike;
  readonly sizeRecordOffset: number;
  readonly arrayOffset: number;
  readonly imageOffsets: readonly number[];
}

const writeStrikeIndex = ({
  cblc,
  strike,
  sizeRecordOffset,
  arrayOffset,
  imageOffsets,
}: StrikeIndexOptions) => {
  const data = viewOf(cblc);
  const subtableOffsets = Array.scan(
    strike.ranges,
    strike.ranges.length * INDEX_ENTRY_LENGTH,
    (offset, range) => offset + subtableLength(range),
  );

  cblc.set(strike.sizeRecord, sizeRecordOffset);
  data.setUint32(sizeRecordOffset, arrayOffset);
  data.setUint32(sizeRecordOffset + 4, strikeIndexLength(strike));
  data.setUint32(sizeRecordOffset + 8, strike.ranges.length);
  strike.ranges.forEach((range, index) => {
    const entry = arrayOffset + index * INDEX_ENTRY_LENGTH;
    const subtable = arrayOffset + (subtableOffsets[index] ?? 0);

    data.setUint16(entry, range.firstGlyph);
    data.setUint16(entry + 2, range.firstGlyph + range.records.length - 1);
    data.setUint32(entry + 4, subtableOffsets[index] ?? 0);
    data.setUint16(subtable, 1);
    data.setUint16(subtable + 2, range.imageFormat);
    data.setUint32(subtable + 4, imageOffsets[index] ?? 0);
    glyphOffsets(range).forEach((offset, glyph) => {
      data.setUint32(subtable + INDEX_SUBTABLE_HEADER_LENGTH + glyph * 4, offset);
    });
  });
};

export const writeBitmapStrikes = (strikes: readonly BitmapStrike[]) => {
  const ranges = Array.flatMap(strikes, (strike) => strike.ranges);
  const imageOffsets = Array.scan(
    ranges,
    CBDT_HEADER_LENGTH,
    (offset, range) => offset + recordsLength(range),
  );
  const arrayOffsets = Array.scan(
    strikes,
    CBLC_HEADER_LENGTH + strikes.length * SIZE_RECORD_LENGTH,
    (offset, strike) => offset + strikeIndexLength(strike),
  );
  const firstRanges = Array.scan(strikes, 0, (index, strike) => index + strike.ranges.length);
  const cbdt = new Uint8Array(imageOffsets[ranges.length] ?? CBDT_HEADER_LENGTH);
  const cblc = new Uint8Array(arrayOffsets[strikes.length] ?? CBLC_HEADER_LENGTH);

  viewOf(cbdt).setUint32(0, BITMAP_TABLE_VERSION);
  viewOf(cblc).setUint32(0, BITMAP_TABLE_VERSION);
  viewOf(cblc).setUint32(4, strikes.length);
  ranges.forEach((range, index) => {
    const offsets = glyphOffsets(range);

    range.records.forEach((record, glyph) => {
      cbdt.set(record, (imageOffsets[index] ?? 0) + (offsets[glyph] ?? 0));
    });
  });
  strikes.forEach((strike, index) => {
    const firstRange = firstRanges[index] ?? 0;

    writeStrikeIndex({
      cblc,
      strike,
      sizeRecordOffset: CBLC_HEADER_LENGTH + index * SIZE_RECORD_LENGTH,
      arrayOffset: arrayOffsets[index] ?? 0,
      imageOffsets: imageOffsets.slice(firstRange, firstRange + strike.ranges.length),
    });
  });

  return { CBLC: cblc, CBDT: cbdt };
};

export const bitmapGlyphImage = (record: Uint8Array, imageFormat: number) => {
  const metricsLength = IMAGE_DATA_START[imageFormat];

  if (metricsLength === undefined || record.length < metricsLength + 4) return Option.none();

  const length = viewOf(record).getUint32(metricsLength);

  return Option.some(record.subarray(metricsLength + 4, metricsLength + 4 + length));
};
