import { Schema } from "effect";

const MediaUrl = Schema.String.pipe(Schema.pattern(/^https:\/\/static\d*\.klipy\.com\//));

const GifFile = Schema.Struct({
  url: MediaUrl,
  width: Schema.Number.pipe(Schema.positive()),
  height: Schema.Number.pipe(Schema.positive()),
});

export const KlipyGif = Schema.Struct({
  id: Schema.Number,
  slug: Schema.NonEmptyString,
  title: Schema.String,
  type: Schema.Literal("gif"),
  file: Schema.Struct({
    hd: Schema.Struct({ gif: GifFile }),
    sm: Schema.Struct({ gif: GifFile }),
  }),
});

export type KlipyGif = typeof KlipyGif.Type;

export const KlipyPage = Schema.Struct({
  result: Schema.Literal(true),
  data: Schema.Struct({
    data: Schema.Array(KlipyGif),
    current_page: Schema.Int.pipe(Schema.positive()),
    has_next: Schema.Boolean,
  }),
});

export type KlipyPage = typeof KlipyPage.Type;

export interface GifSearchOptions {
  apiKey: string;
  query: string;
  page: number;
}

export interface GifShareOptions {
  apiKey: string;
  slug: string;
  query: string;
}

export class GifUnavailable extends Schema.TaggedError<GifUnavailable>()("GifUnavailable", {}) {}
