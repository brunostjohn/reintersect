import { Schema } from "effect";

export const SectionPartMeta = Schema.Struct({ level: Schema.Int });

export const SheetPartMeta = Schema.Struct({
  rows: Schema.Int,
  cols: Schema.Int,
  header: Schema.Array(Schema.String),
});

export const SegmentPartMeta = Schema.Struct({ startMs: Schema.Int, endMs: Schema.Int });

export const PartMeta = Schema.Union(SectionPartMeta, SheetPartMeta, SegmentPartMeta);

export type PartMeta = typeof PartMeta.Type;
