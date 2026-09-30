import { Array, Match, Option, pipe } from "effect";

const NUMBER_PATTERN =
  /([$€£])?\s?(\d+(?:[.,]\d+)*)\s?(%|per ?cent\b|k\b|m\b|bn\b|thousand\b|million\b|billion\b)?/giu;

const THOUSANDS_GROUPED = /^\d{1,3}(?:,\d{3})+$/u;

export type SpokenNumberKind = "money" | "percent" | "plain";

export interface SpokenNumber {
  readonly kind: SpokenNumberKind;
  readonly value: number;
}

const scaleOf = (unit: string) =>
  Match.value(unit).pipe(
    Match.when("k", () => 1000),
    Match.when("thousand", () => 1000),
    Match.when("m", () => 1_000_000),
    Match.when("million", () => 1_000_000),
    Match.when("bn", () => 1_000_000_000),
    Match.when("billion", () => 1_000_000_000),
    Match.orElse(() => 1),
  );

const isPercent = (unit: string) => unit === "%" || unit.startsWith("per");

const amountOf = (digits: string) =>
  Number.parseFloat(
    THOUSANDS_GROUPED.test(digits) ? digits.replaceAll(",", "") : digits.replace(",", "."),
  );

const kindOf = (currency: string | undefined, unit: string): SpokenNumberKind => {
  if (currency !== undefined) return "money";

  return isPercent(unit) ? "percent" : "plain";
};

export const spokenNumbers = (text: string) =>
  pipe(
    Array.fromIterable(text.matchAll(NUMBER_PATTERN)),
    Array.filterMap(([, currency, digits = "", unit = ""]) => {
      const lower = unit.toLowerCase();
      const amount = amountOf(digits);

      return Option.liftPredicate(
        {
          kind: kindOf(currency, lower),
          value: isPercent(lower) ? amount : amount * scaleOf(lower),
        } satisfies SpokenNumber,
        ({ value }) => Number.isFinite(value),
      );
    }),
  );

const sameNumber = (left: SpokenNumber, right: SpokenNumber) =>
  left.kind === right.kind && left.value === right.value;

export interface NumbersDisagreeOptions {
  readonly said: ReadonlyArray<SpokenNumber>;
  readonly before: ReadonlyArray<SpokenNumber>;
}

export const numbersDisagree = ({ said, before }: NumbersDisagreeOptions) =>
  Array.some(said, (number) => Array.some(before, ({ kind }) => kind === number.kind)) &&
  !Array.some(said, (number) => Array.some(before, (earlier) => sameNumber(number, earlier)));
