import type { ThemeCorpus } from "./corpus.ts";
import type { FuzzRandom } from "./random.ts";
import type { FuzzMode, FuzzProfile } from "./types.ts";
import { Array, Option, Record } from "effect";
import { hasVisibleText } from "#isomorphic/blockUi/attrs/index.ts";
import { CHAOS_STRINGS, PEOPLE } from "./corpus.ts";

export type TextMeasure = "graphemes" | "units";

const CHAOS_KINDS = Record.keys(CHAOS_STRINGS);

const CHAOS_NUMBERS = [
  0,
  -1,
  1,
  -0.5,
  0.1 + 0.2,
  1e-9,
  -1e-9,
  1e6,
  -2.5e6,
  1e15,
  -1e12,
  Number.MAX_SAFE_INTEGER,
  -Number.MAX_SAFE_INTEGER,
  1e300,
  -1e300,
  123_456_789.987_654,
];

const CHAOS_DATES = [
  "1970-01-01",
  "0001-01-01",
  "9999-12-31T23:59:59.999Z",
  "2026-02-28T00:00+14:00",
  "2000-02-29T12:00:00-12:00",
  "2026-10-14T09:30:00Z",
];

const MAX_GRAPHEME_UNITS = 16;

const KEY_CHARACTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-";

const GRAPHEME_SEGMENTER = Option.map(
  Option.fromNullable(globalThis.Intl?.Segmenter),
  (Segmenter) => new Segmenter(undefined, { granularity: "grapheme" }),
);

export const graphemesOf = (text: string) =>
  Option.match(GRAPHEME_SEGMENTER, {
    onNone: () => Array.fromIterable(text),
    onSome: (segmenter) =>
      Array.map(Array.fromIterable(segmenter.segment(text)), ({ segment }) => segment),
  });

const SIZE_OF: { readonly [Measure in TextMeasure]: (piece: string) => number } = {
  graphemes: () => 1,
  units: (piece) => piece.length,
};

export const textSize = (text: string, measure: TextMeasure) =>
  measure === "graphemes" ? graphemesOf(text).length : text.length;

const visibleOrMarked = (pieces: ReadonlyArray<string>) => {
  const kept = Array.join(pieces, "");

  return hasVisibleText(kept) ? kept : Array.join([...pieces.slice(0, -1), "x"], "");
};

export const fitText = (text: string, max: number, measure: TextMeasure = "graphemes") => {
  const pieces = graphemesOf(text);
  const ends = Array.scan(pieces, 0, (size, piece) => size + SIZE_OF[measure](piece)).slice(1);
  const count = Option.getOrElse(
    Array.findFirstIndex(ends, (end) => end > max),
    () => pieces.length,
  );

  return visibleOrMarked(pieces.slice(0, count));
};

const padTo = (text: string, max: number, measure: TextMeasure) =>
  `${text}${"x".repeat(Math.max(0, max - textSize(text, measure)))}`;

export interface FuzzTextOptions {
  readonly rng: FuzzRandom;
  readonly mode: FuzzMode;
  readonly profile: FuzzProfile;
  readonly corpus: ThemeCorpus;
}

export class FuzzText {
  readonly #rng: FuzzRandom;
  readonly #mode: FuzzMode;
  readonly #profile: FuzzProfile;
  readonly #corpus: ThemeCorpus;

  constructor({ rng, mode, profile, corpus }: FuzzTextOptions) {
    this.#rng = rng;
    this.#mode = mode;
    this.#profile = profile;
    this.#corpus = corpus;
  }

  get chaotic() {
    return this.#mode === "chaos";
  }

  #maxed() {
    return this.chaotic && this.#rng.chance(this.#profile === "long" ? 0.7 : 0.2);
  }

  chaos(max: number, measure: TextMeasure = "graphemes") {
    if (this.#profile === "wide" && this.#rng.chance(0.7)) {
      return fitText(this.#rng.pick(CHAOS_STRINGS.tiny), max, measure);
    }

    const piece = this.#rng.pick(CHAOS_STRINGS[this.#rng.pick(CHAOS_KINDS)]);

    if (!this.#maxed()) return fitText(piece, max, measure);

    const repeated = Array.join(
      Array.makeBy(Math.ceil(max / Math.max(1, textSize(piece, measure))) + 1, () => piece),
      " ",
    );

    return padTo(fitText(repeated, max, measure), max, measure);
  }

  #themed(pool: ReadonlyArray<string>, max: number, measure: TextMeasure) {
    if (this.chaotic && this.#rng.chance(0.85)) return this.chaos(max, measure);

    return fitText(this.#rng.pick(pool), max, measure);
  }

  label(max: number) {
    return this.#themed(this.#corpus.labels, max, "graphemes");
  }

  title(max: number) {
    return this.#themed(this.#corpus.titles, max, "graphemes");
  }

  value(max: number, measure: TextMeasure = "graphemes") {
    return this.#themed(this.#corpus.values, max, measure);
  }

  tag(max: number) {
    return this.#themed(this.#corpus.tags, max, "graphemes");
  }

  sentence(max: number, measure: TextMeasure = "graphemes") {
    return this.#themed(this.#corpus.sentences, max, measure);
  }

  name(max: number) {
    return this.#themed(PEOPLE, max, "graphemes");
  }

  prose(length: number, measure: TextMeasure = "graphemes") {
    const pieces = Array.makeBy(Math.ceil(length / 24) + 1, () =>
      this.chaotic ? this.chaos(400) : this.#rng.pick(this.#corpus.sentences),
    );
    const joined = Array.join(pieces, " ").slice(0, length * MAX_GRAPHEME_UNITS);

    return this.chaotic && this.#maxed()
      ? padTo(fitText(joined, length, measure), length, measure)
      : fitText(joined, length, measure);
  }

  key(prefix: string, index: number) {
    const noise = Array.join(
      Array.makeBy(64, () => this.#rng.pick(Array.fromIterable(KEY_CHARACTERS))),
      "",
    );
    const tail = this.chaotic && this.#rng.chance(0.3) ? `_${noise}` : "";

    return `${prefix}${index}${tail}`.slice(0, 64);
  }

  url(path = "item") {
    const base = `https://${this.#corpus.host}/${path}/${this.#rng.int(1, 99_999)}`;

    if (!this.chaotic || this.#rng.chance(0.5)) return base;

    return this.#rng.pick([
      `${base}?${Array.join(
        Array.makeBy(this.#rng.int(10, 120), (index) => `param${index}=value${index}`),
        "&",
      )}`.slice(0, 2048),
      `https://xn--e1afmkfd.xn--p1ai/${encodeURIComponent("путь/к/файлу")}`,
      `https://example.com:8443/${"deep/".repeat(this.#rng.int(20, 300))}end`.slice(0, 2048),
      "https://a.co",
      `https://user:secret@example.com/${encodeURIComponent("🚀 launch")}#${"frag".repeat(20)}`,
    ]);
  }

  number(min = Number.NEGATIVE_INFINITY) {
    const candidates = this.chaotic
      ? CHAOS_NUMBERS
      : Array.makeBy(6, () => Math.round(this.#rng.next() * 10 ** this.#rng.int(1, 4)));

    return Math.max(min, this.#rng.pick(candidates));
  }

  date(dateOnly = false) {
    if (this.chaotic && this.#rng.chance(0.6)) {
      return this.#rng.pick(Array.filter(CHAOS_DATES, (date) => !dateOnly || date.length === 10));
    }

    const day = new Date(
      Date.UTC(2026, 9, this.#rng.int(1, 28), this.#rng.int(0, 23), this.#rng.int(0, 59)),
    );

    return dateOnly ? day.toISOString().slice(0, 10) : day.toISOString();
  }
}
