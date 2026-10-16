import type { NumberFormat } from "#isomorphic/blockUi/attrs/index.ts";
import { Array, Duration, HashSet, Match, Option, pipe } from "effect";

export type NumberDensity = "full" | "axis";

export interface FormattedNumber {
  readonly text: string;
  readonly exact: string;
  readonly compact: boolean;
}

export interface FormatBlockNumberOptions {
  readonly value: number;
  readonly format?: NumberFormat | undefined;
  readonly unit?: string | undefined;
  readonly currency?: string | undefined;
  readonly density?: NumberDensity | undefined;
  readonly signed?: boolean | undefined;
  readonly hydrated: boolean;
}

export interface FormatBlockDurationOptions {
  readonly ms: number;
  readonly hydrated: boolean;
}

type DurationUnit = "year" | "day" | "hour" | "minute" | "second" | "millisecond";

interface DurationPart {
  readonly unit: DurationUnit;
  readonly amount: number;
}

interface Precision {
  readonly options: Intl.NumberFormatOptions;
  readonly compact: boolean;
}

export const COMPACT_FROM = {
  full: 1_000_000,
  axis: 10_000,
} as const satisfies { readonly [Density in NumberDensity]: number };

const SCIENTIFIC_FROM = 1e15;

const EXACT_SCIENTIFIC_FROM = 1e21;

const TINY_BELOW = 0.01;

const PERCENT_DETAIL_BELOW = 0.1;

const BYTE_BASE = 1000;

const MINUS = "\u2212";

const UNIT_SPACE = "\u00A0";

const WORD_UNIT = /^\p{L}/u;

const BYTE_UNITS = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte", "petabyte"] as const;

const COMPACTABLE: ReadonlyArray<NumberFormat> = ["number", "currency"];

const NUMERIC_PARTS = HashSet.make<ReadonlyArray<Intl.NumberFormatPartTypes>>(
  "integer",
  "fraction",
  "compact",
  "exponentInteger",
);

const SECOND_MS = Duration.toMillis(Duration.seconds(1));

const DURATION_STEPS: ReadonlyArray<readonly [DurationUnit, number]> = [
  ["year", Duration.toMillis(Duration.days(365))],
  ["day", Duration.toMillis(Duration.days(1))],
  ["hour", Duration.toMillis(Duration.hours(1))],
  ["minute", Duration.toMillis(Duration.minutes(1))],
  ["second", SECOND_MS],
];

const DURATION_LETTERS = {
  year: "y",
  day: "d",
  hour: "h",
  minute: "m",
  second: "s",
  millisecond: "ms",
} as const satisfies { readonly [Unit in DurationUnit]: string };

const SCIENTIFIC: Intl.NumberFormatOptions = {
  notation: "scientific",
  maximumSignificantDigits: 3,
};

const EXACT_SCIENTIFIC: Intl.NumberFormatOptions = {
  notation: "scientific",
  maximumSignificantDigits: 6,
};

const COMPACT: Intl.NumberFormatOptions = { notation: "compact", maximumSignificantDigits: 3 };

export const blockLocale = (hydrated: boolean) => (hydrated ? undefined : "en-US");

const intlText = (locale: string | undefined, options: Intl.NumberFormatOptions, value: number) => {
  const parts = new Intl.NumberFormat(locale, options).formatToParts(value);
  const spaced = Array.map(parts, (part, index) =>
    part.type === "unit" && index > 0 && HashSet.has(NUMERIC_PARTS, parts[index - 1].type)
      ? ` ${part.value}`
      : part.value,
  );

  return Array.join(spaced, "").replace("-", MINUS);
};

const signPrefix = (value: number, signed: boolean) =>
  Match.value(Math.sign(value)).pipe(
    Match.when(-1, () => MINUS),
    Match.when(1, () => (signed ? "+" : "")),
    Match.orElse(() => ""),
  );

const formatOf = (options: FormatBlockNumberOptions) => options.format ?? "number";

const byteExponent = (magnitude: number) =>
  magnitude < BYTE_BASE
    ? 0
    : Math.min(BYTE_UNITS.length - 1, Math.floor(Math.log(magnitude) / Math.log(BYTE_BASE)));

const styleOf = (options: FormatBlockNumberOptions, exponent: number) =>
  Match.value(formatOf(options)).pipe(
    Match.when("percent", (): Intl.NumberFormatOptions => ({ style: "percent" })),
    Match.when(
      "currency",
      (): Intl.NumberFormatOptions => ({ style: "currency", currency: options.currency }),
    ),
    Match.when(
      "bytes",
      (): Intl.NumberFormatOptions => ({
        style: "unit",
        unit: BYTE_UNITS[exponent],
        unitDisplay: exponent === 0 ? "narrow" : "short",
      }),
    ),
    Match.orElse((): Intl.NumberFormatOptions => ({})),
  );

const exactStyleOf = (options: FormatBlockNumberOptions): Intl.NumberFormatOptions =>
  formatOf(options) === "bytes"
    ? { style: "unit", unit: BYTE_UNITS[0], unitDisplay: "long" }
    : styleOf(options, 0);

const roundedPrecision = (options: FormatBlockNumberOptions, exponent: number) =>
  Match.value(formatOf(options)).pipe(
    Match.when(
      "percent",
      (): Intl.NumberFormatOptions => ({
        maximumFractionDigits: Math.abs(options.value) < PERCENT_DETAIL_BELOW ? 1 : 0,
      }),
    ),
    Match.when(
      "currency",
      (): Intl.NumberFormatOptions =>
        Number.isInteger(options.value)
          ? { minimumFractionDigits: 0, maximumFractionDigits: 0 }
          : {},
    ),
    Match.when(
      "bytes",
      (): Intl.NumberFormatOptions => ({ maximumFractionDigits: exponent === 0 ? 0 : 1 }),
    ),
    Match.orElse((): Intl.NumberFormatOptions => ({ maximumFractionDigits: 2 })),
  );

interface TextPrecisionOptions {
  readonly options: FormatBlockNumberOptions;
  readonly shown: number;
  readonly exponent: number;
}

const textPrecision = ({ options, shown, exponent }: TextPrecisionOptions): Precision => {
  const magnitude = Math.abs(shown);

  if (magnitude >= SCIENTIFIC_FROM) return { options: SCIENTIFIC, compact: true };
  if (
    Array.contains(COMPACTABLE, formatOf(options)) &&
    magnitude >= COMPACT_FROM[options.density ?? "full"]
  ) {
    return { options: COMPACT, compact: true };
  }

  return { options: roundedPrecision(options, exponent), compact: exponent > 0 };
};

const withUnit = (text: string, options: FormatBlockNumberOptions) =>
  options.unit === undefined || formatOf(options) !== "number"
    ? text
    : `${text}${WORD_UNIT.test(options.unit) ? UNIT_SPACE : ""}${options.unit}`;

const isTiny = (options: FormatBlockNumberOptions) => {
  const magnitude = Math.abs(options.value);

  return formatOf(options) === "number" && magnitude > 0 && magnitude < TINY_BELOW;
};

const formatNumeric = (options: FormatBlockNumberOptions): FormattedNumber => {
  const locale = blockLocale(options.hydrated);
  const signDisplay = options.signed ? "exceptZero" : "auto";
  const exponent = formatOf(options) === "bytes" ? byteExponent(Math.abs(options.value)) : 0;
  const shown = options.value / BYTE_BASE ** exponent;
  const exactPrecision =
    Math.abs(options.value) >= EXACT_SCIENTIFIC_FROM
      ? EXACT_SCIENTIFIC
      : { maximumFractionDigits: 20 };
  const exact = withUnit(
    intlText(locale, { ...exactStyleOf(options), ...exactPrecision, signDisplay }, options.value),
    options,
  );

  if (isTiny(options)) {
    const floor = intlText(locale, { maximumFractionDigits: 2 }, TINY_BELOW);
    const sign = signPrefix(options.value, options.signed ?? false);

    return { text: withUnit(`${sign}<${floor}`, options), exact, compact: true };
  }

  const precision = textPrecision({ options, shown, exponent });
  const text = intlText(
    locale,
    { ...styleOf(options, exponent), ...precision.options, signDisplay },
    shown,
  );

  return { text: withUnit(text, options), exact, compact: precision.compact };
};

const partText = (locale: string | undefined, { unit, amount }: DurationPart) => {
  const digits = amount >= SCIENTIFIC_FROM ? SCIENTIFIC : { maximumFractionDigits: 0 };

  return pipe(
    Option.liftThrowable(
      () =>
        new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "narrow", ...digits }),
    )(),
    Option.match({
      onNone: () =>
        `${new Intl.NumberFormat(locale, digits).format(amount)}${DURATION_LETTERS[unit]}`,
      onSome: (formatter) => formatter.format(amount),
    }),
  );
};

const joined = (locale: string | undefined, parts: ReadonlyArray<DurationPart>) =>
  Array.join(
    Array.map(parts, (part) => partText(locale, part)),
    " ",
  );

const stepIndexOf = (ms: number) =>
  Option.getOrElse(
    Array.findFirstIndex(DURATION_STEPS, ([, size]) => ms >= size),
    () => DURATION_STEPS.length - 1,
  );

const granularityAt = (index: number) => (DURATION_STEPS[index + 1] ?? DURATION_STEPS[index])[1];

const leadingParts = (ms: number) => {
  const granularity = granularityAt(stepIndexOf(ms));
  const rounded = Math.round(ms / granularity) * granularity;
  const index = stepIndexOf(rounded);
  const [unit, size] = DURATION_STEPS[index];
  const amount = Math.floor(rounded / size);
  const rest = Option.map(
    Option.fromNullable(DURATION_STEPS[index + 1]),
    ([smallUnit, smallSize]): DurationPart => ({
      unit: smallUnit,
      amount: Math.round((rounded - amount * size) / smallSize),
    }),
  );

  return [{ unit, amount }, ...Option.toArray(Option.filter(rest, (part) => part.amount > 0))];
};

const exactParts = (ms: number) =>
  pipe(
    DURATION_STEPS,
    Array.mapAccum(ms, (left, [unit, size]): readonly [number, DurationPart] => [
      left % size,
      { unit, amount: Math.floor(left / size) },
    ]),
    ([remainder, parts]): ReadonlyArray<DurationPart> => [
      ...parts,
      { unit: "millisecond", amount: remainder },
    ],
    Array.filter((part) => part.amount > 0),
  );

export const formatBlockDuration = ({ ms, hydrated }: FormatBlockDurationOptions) => {
  const locale = blockLocale(hydrated);
  const whole = Math.round(Math.abs(ms));
  const sign = signPrefix(ms, false);

  if (whole === 0) {
    const zero = partText(locale, { unit: "second", amount: 0 });

    return { text: zero, exact: zero, compact: false };
  }
  if (whole < SECOND_MS) {
    const short = `${sign}${partText(locale, { unit: "millisecond", amount: whole })}`;

    return { text: short, exact: short, compact: false };
  }

  const text = `${sign}${joined(locale, leadingParts(whole))}`;
  const exact = `${sign}${joined(locale, exactParts(whole))}`;

  return { text, exact, compact: text !== exact };
};

const signedDuration = (options: FormatBlockNumberOptions) => {
  const duration = formatBlockDuration({ ms: Math.abs(options.value), hydrated: options.hydrated });
  const sign = signPrefix(options.value, options.signed ?? false);

  return {
    text: `${sign}${duration.text}`,
    exact: `${sign}${duration.exact}`,
    compact: duration.compact,
  };
};

export const formatBlockNumber = (options: FormatBlockNumberOptions): FormattedNumber =>
  formatOf(options) === "duration" ? signedDuration(options) : formatNumeric(options);
