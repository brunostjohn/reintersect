import { Array, HashSet, pipe, Schema } from "effect";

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
const UNICODE_MINUS_PATTERN = /\u2212/gu;
const DASH_PATTERN = /(^|[^\p{L}\p{N}])-(?=\d)|[-\p{Pd}]+/gu;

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

export const IncludedTextSchema = Schema.String.pipe(Schema.nonEmptyString());

export const IncludedTextExpectationSchema = Schema.Union(
  IncludedTextSchema,
  Schema.Array(IncludedTextSchema).pipe(Schema.minItems(1)),
);

export type IncludedTextExpectation = typeof IncludedTextExpectationSchema.Type;

export const normalizeEvalText = (value: string) =>
  value
    .toLocaleLowerCase()
    .replace(UNICODE_MINUS_PATTERN, "-")
    .replace(HUNDREDS_NUMBER_WORD_PATTERN, normalizeHundredsNumberWord)
    .replace(COMPOUND_NUMBER_WORD_PATTERN, (_, tens: string, ones: string) =>
      String(Number(NUMBER_WORD_VALUES[tens]) + Number(NUMBER_WORD_VALUES[ones])),
    )
    .replace(NUMBER_WORD_PATTERN, (word) => NUMBER_WORD_VALUES[word] ?? word)
    .replace(/(?<=\d),(?=\d)/gu, "")
    .replace(DASH_PATTERN, (match, numericPrefix: string | undefined) =>
      numericPrefix === undefined ? " " : match,
    )
    .replace(/\s+/gu, " ")
    .trim();

const normalizedNumericTokens = (value: string) =>
  pipe(value.match(/-?\d+(?:\.\d+)?/gu) ?? Array.empty<string>(), HashSet.fromIterable);

const normalizedWordTokens = (value: string) =>
  pipe(
    value.match(/[\p{L}\p{N}]+/gu) ?? Array.empty<string>(),
    Array.filter((word) => word.length >= 3),
    HashSet.fromIterable,
  );

export const expectedTextLabel = (expected: IncludedTextExpectation) =>
  Array.join(Array.ensure(expected), " | ");

export const includesText = (value: string, expected: IncludedTextExpectation) => {
  const normalized = normalizeEvalText(value);

  return Array.ensure(expected).some((candidate) => {
    const normalizedCandidate = normalizeEvalText(candidate);
    const requiresUnsignedNumericBoundary = /^(?:[$€£¥])?\d/u.test(normalizedCandidate);
    const candidatePrefixes = pipe(normalized.split(normalizedCandidate), Array.dropRight(1));

    return Array.some(
      candidatePrefixes,
      (prefix) => !(requiresUnsignedNumericBoundary && prefix.endsWith("-")),
    );
  });
};

export const numericTokens = (value: string) => normalizedNumericTokens(normalizeEvalText(value));

export const substantiallyMatches = (statement: string, content: string) => {
  const normalizedStatement = normalizeEvalText(statement);
  const normalizedContent = normalizeEvalText(content);
  const statementNumbers = normalizedNumericTokens(normalizedStatement);
  const contentNumbers = normalizedNumericTokens(normalizedContent);
  const preservesNumbers =
    HashSet.size(statementNumbers) > 0 && HashSet.isSubset(statementNumbers, contentNumbers);
  const overlappingWords = HashSet.size(
    HashSet.intersection(
      normalizedWordTokens(normalizedStatement),
      normalizedWordTokens(normalizedContent),
    ),
  );

  return preservesNumbers || overlappingWords >= 4;
};

export const sentenceCount = (value: string) => value.match(/[.!?](?=\s|$)/gu)?.length ?? 0;

export const wordCount = (value: string) => value.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
