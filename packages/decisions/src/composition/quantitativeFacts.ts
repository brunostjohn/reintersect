import type { QuantitativeFact } from "./types";
import { Array, HashSet, Option, pipe } from "effect";

const NUMBER_WORD_VALUES: Readonly<Record<string, string>> = {
  zero: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  eleven: "11",
  twelve: "12",
  thirteen: "13",
  fourteen: "14",
  fifteen: "15",
  sixteen: "16",
  seventeen: "17",
  eighteen: "18",
  nineteen: "19",
  twenty: "20",
  thirty: "30",
  forty: "40",
  fifty: "50",
  sixty: "60",
  seventy: "70",
  eighty: "80",
  ninety: "90",
  hundred: "100",
};
const NUMBER_WORD_PATTERN = new RegExp(
  `\\b(${Object.keys(NUMBER_WORD_VALUES).join("|")})\\b`,
  "gu",
);
const ONE_TO_NINE_WORDS = "one|two|three|four|five|six|seven|eight|nine";
const ZERO_TO_NINETEEN_WORDS =
  "zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen";
const TENS_WORDS = "twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety";
const HUNDREDS_NUMBER_WORD_PATTERN = new RegExp(
  `\\b(?:${ONE_TO_NINE_WORDS})\\s+hundred(?:\\s+(?:and\\s+)?(?:(?:${TENS_WORDS})(?:[-\\p{Pd}\\s]+(?:${ONE_TO_NINE_WORDS}))?|(?:${ZERO_TO_NINETEEN_WORDS})))?\\b`,
  "gu",
);
const COMPOUND_NUMBER_WORD_PATTERN =
  /\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[-\p{Pd}\s]+(one|two|three|four|five|six|seven|eight|nine)\b/gu;
const NUMBER_PATTERN = /-?\d+(?:\.\d+)?/gu;
const NUMBER_UNIT =
  "%|(?:percent|milliseconds?|ms|seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|dates?|bytes?|kb|mb|gb|tb|requests?|users?|customers?|items?|records?|rows?|times?|x)\\b";
const COUNTABLE_UNIT =
  "milliseconds?|ms|seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|bytes?|kb|mb|gb|tb|requests?|users?|customers?|items?|records?|rows?|times?";
const DURATION_UNIT =
  "milliseconds?|ms|seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?";
const IMPLICIT_DURATION_ONE_PATTERN = new RegExp(
  `\\b(?:(?:a|an|one)(?:\\s+full)?|full)\\s+(?=(?:${DURATION_UNIT})\\b)`,
  "gu",
);
const EXPLICIT_SINGLE_ONE_PATTERN = new RegExp(`\\bsingle\\s+(?=(?:${COUNTABLE_UNIT})\\b)`, "gu");
const UNIT_MODIFIER = "(?:(?:full|calendar|business|consecutive)\\s+)*";
const CALENDAR_MONTH =
  "january|february|march|april|may|june|july|august|september|october|november|december";
const CALENDAR_MONTH_NUMBERS: Readonly<Record<string, string>> = {
  january: "01",
  february: "02",
  march: "03",
  april: "04",
  may: "05",
  june: "06",
  july: "07",
  august: "08",
  september: "09",
  october: "10",
  november: "11",
  december: "12",
};
const DIRECT_NUMBER_CONTEXT = new RegExp(`^${UNIT_MODIFIER}(${NUMBER_UNIT})`, "iu");
const RATE_NUMBER_CONTEXT = new RegExp(
  `^([\\p{L}-]+)\\s+(?:per|1|each|every)\\s+(${DURATION_UNIT})\\b`,
  "iu",
);
const RANGE_NUMBER_CONTEXT = new RegExp(
  `^(?:to|through|and)\\s+-?\\d+(?:\\.\\d+)?\\s+${UNIT_MODIFIER}(${NUMBER_UNIT})`,
  "iu",
);
const PREFIX_NUMBER_CONTEXT = new RegExp(
  `(?:phase|tier|priority|step|option|version|${CALENDAR_MONTH})\\s*$`,
  "iu",
);
const COUNT_RATIO_SUFFIX = /^(?:out\s+)?of\s+(-?\d+(?:\.\d+)?)/u;
const COUNT_RATIO_DENOMINATOR_PREFIX = /\d+(?:\.\d+)?\s+(?:out\s+)?of\s*$/u;
const CLOCK_SUFFIX = /^:\d{1,2}(?:\s|$)/u;
const CLOCK_PREFIX = /\d{1,2}:\s*$/u;
const ISO_DATE = /\b(\d{4})-(\d{2})-(\d{2})\b/gu;
const CALENDAR_DATE = new RegExp(
  `\\b(${CALENDAR_MONTH})\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`,
  "giu",
);
const PARTIAL_CALENDAR_DATE = new RegExp(
  `\\b(${CALENDAR_MONTH})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`,
  "giu",
);
const RANGE_DASH = /(?<=\d)[-\p{Pd}](?=\d)/gu;
const BETWEEN_RANGE = /\bbetween\s+(-?\d+(?:\.\d+)?)\s+and\s+(-?\d+(?:\.\d+)?)/giu;
const CLAUSE_BOUNDARY = /\.(?!\d)|[!?;]|\b(?:and|but|whereas|while)\b|,(?=\s)/iu;
const FACT_CONTEXT_STOP_WORDS = HashSet.fromIterable([
  "above",
  "after",
  "are",
  "before",
  "been",
  "being",
  "below",
  "can",
  "could",
  "current",
  "does",
  "during",
  "each",
  "every",
  "fell",
  "for",
  "from",
  "full",
  "had",
  "has",
  "have",
  "increased",
  "into",
  "its",
  "minute",
  "minutes",
  "month",
  "months",
  "not",
  "only",
  "over",
  "per",
  "percent",
  "reached",
  "remained",
  "reported",
  "rose",
  "same",
  "second",
  "seconds",
  "than",
  "that",
  "the",
  "their",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "under",
  "was",
  "week",
  "weeks",
  "were",
  "when",
  "where",
  "which",
  "will",
  "with",
  "would",
  "year",
  "years",
]);

const normalizeHundredsNumberWord = (phrase: string) => {
  const [hundreds, , tensOrSmall, ones] = phrase
    .split(/[-\p{Pd}\s]+/u)
    .filter((word) => word !== "and");

  return String(
    Number(NUMBER_WORD_VALUES[hundreds ?? "zero"]) * 100 +
      Number(NUMBER_WORD_VALUES[tensOrSmall ?? "zero"]) +
      Number(NUMBER_WORD_VALUES[ones ?? "zero"]),
  );
};

const normalizeUnit = (value: string) => {
  const normalized = value
    .toLocaleLowerCase()
    .replace(/^percent$/u, "%")
    .replace(/^(?:milliseconds?|ms)$/u, "ms")
    .replace(/^(?:seconds?|secs?)$/u, "second")
    .replace(/^(?:minutes?|mins?)$/u, "minute")
    .replace(/^(?:hours?|hrs?)$/u, "hour");

  return normalized === "ms" || normalized === "%" ? normalized : normalized.replace(/s$/u, "");
};

const normalizeText = (value: string) =>
  value
    .toLocaleLowerCase()
    .replace(/\u2212/gu, "-")
    .replace(IMPLICIT_DURATION_ONE_PATTERN, "1 ")
    .replace(EXPLICIT_SINGLE_ONE_PATTERN, "1 ")
    .replace(HUNDREDS_NUMBER_WORD_PATTERN, normalizeHundredsNumberWord)
    .replace(COMPOUND_NUMBER_WORD_PATTERN, (_, tens: string, ones: string) =>
      String(Number(NUMBER_WORD_VALUES[tens]) + Number(NUMBER_WORD_VALUES[ones])),
    )
    .replace(NUMBER_WORD_PATTERN, (word) => NUMBER_WORD_VALUES[word] ?? word)
    .replace(/(?<=\d),(?=\d)/gu, "")
    .replace(/(^|[^\p{L}\p{N}])-(?=\d)|[-\p{Pd}]+/gu, (match, numericPrefix: string | undefined) =>
      numericPrefix === undefined ? " " : match,
    )
    .replace(/\s+/gu, " ")
    .trim();

const claimContext = (value: string) =>
  pipe(
    value.match(/[\p{L}\p{N}]+/gu) ?? Array.empty<string>(),
    Array.filter((word) => word.length >= 3),
    Array.filter((word) => !/^\d+(?:\.\d+)?$/u.test(word)),
    Array.filter((word) => !HashSet.has(FACT_CONTEXT_STOP_WORDS, word)),
    HashSet.fromIterable,
  );

const quantitativeFact = (value: string, match: RegExpExecArray) => {
  const [number] = match;
  const { index } = match;
  const before = value.slice(0, index);
  const after = value.slice(index + number.length).trimStart();
  const currency = before.match(/[$€£¥]\s*$/u)?.[0]?.trim();
  const rate = after.match(RATE_NUMBER_CONTEXT);
  const parsedUnit =
    after.match(DIRECT_NUMBER_CONTEXT)?.[1] ?? after.match(RANGE_NUMBER_CONTEXT)?.[1];
  const ratioTotal = after.match(COUNT_RATIO_SUFFIX)?.[1];
  const clock = CLOCK_SUFFIX.test(after) || CLOCK_PREFIX.test(before);
  const numericValue = Math.abs(Number(number));

  if (clock) return Option.none<QuantitativeFact>();

  const contextual =
    currency !== undefined ||
    rate !== null ||
    parsedUnit !== undefined ||
    PREFIX_NUMBER_CONTEXT.test(before) ||
    ratioTotal !== undefined;

  if (COUNT_RATIO_DENOMINATOR_PREFIX.test(before)) return Option.none<QuantitativeFact>();
  if (numericValue < 10 && !contextual && !number.includes(".") && !number.startsWith("-")) {
    return Option.none<QuantitativeFact>();
  }

  const valuePart = String(Number(number));
  const parsedUnitName = pipe(
    Option.fromNullable(parsedUnit),
    Option.map(normalizeUnit),
    Option.getOrNull,
  );
  const rateUnit = pipe(
    Option.fromNullable(rate),
    Option.map(([, numerator, period]) => `${normalizeUnit(numerator)}/${normalizeUnit(period)}`),
    Option.getOrNull,
  );
  const claimUnit =
    ratioTotal === undefined ? (rateUnit ?? parsedUnitName) : `of ${Number(ratioTotal)}`;
  const unit = currency ?? claimUnit;

  return Option.some({ context: claimContext(value), unit, value: valuePart });
};

export const quantitativeFacts = (value: string) => {
  const normalized = normalizeText(
    value
      .replace(ISO_DATE, "$1$2$3 date")
      .replace(CALENDAR_DATE, (_, month: string, day: string, year: string) =>
        [
          year,
          CALENDAR_MONTH_NUMBERS[month.toLocaleLowerCase()],
          day.padStart(2, "0"),
          " date",
        ].join(""),
      )
      .replace(PARTIAL_CALENDAR_DATE, (_, month: string, day: string) =>
        [CALENDAR_MONTH_NUMBERS[month.toLocaleLowerCase()], day.padStart(2, "0"), " date"].join(""),
      )
      .replace(RANGE_DASH, " to ")
      .replace(BETWEEN_RANGE, "$1 to $2"),
  );

  return pipe(
    normalized.split(CLAUSE_BOUNDARY),
    Array.filter((clause) => clause.trim().length > 0),
    Array.flatMap((clause) => {
      const matches = Array.fromIterable(clause.matchAll(NUMBER_PATTERN));

      return Array.filterMap(matches, (match) => quantitativeFact(clause, match));
    }),
  );
};

export const quantitativeFactContextsOverlap = (left: QuantitativeFact, right: QuantitativeFact) =>
  HashSet.size(left.context) === 0 ||
  HashSet.size(right.context) === 0 ||
  HashSet.size(HashSet.intersection(left.context, right.context)) > 0;

export const quantitativeFactValuesMatch = (left: QuantitativeFact, right: QuantitativeFact) =>
  left.value === right.value ||
  (left.unit === "date" &&
    right.unit === "date" &&
    (left.value.endsWith(right.value) || right.value.endsWith(left.value)));

const rateNumerator = (unit: string | null) =>
  unit?.match(/^(.+)\/(?:ms|second|minute|hour|day|week|month|year)$/u)?.[1];

export const quantitativeFactUnitsComparable = (
  left: QuantitativeFact,
  right: QuantitativeFact,
) => {
  if (left.unit === right.unit) return true;

  const leftRate = rateNumerator(left.unit);
  const rightRate = rateNumerator(right.unit);

  return leftRate !== undefined && leftRate === rightRate;
};
