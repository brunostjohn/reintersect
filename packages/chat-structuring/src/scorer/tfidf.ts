import { Array, HashSet, Option, pipe, Record, String } from "effect";
import { normalizedText } from "#acts/index";

const WORD_SEPARATOR = /[^\p{L}\p{N}]+/u;

const MIN_WORD_LENGTH = 2;

const STOPWORDS = HashSet.fromIterable(
  [
    "about above after again all also am an and any are as at be been before being below",
    "between both but by can could did do does doing down during each etc few for",
    "from further get got had has have having he her here hers him his how if in into is it its",
    "just let like me more most my no nor not of off on once only or other our ours out",
    "over own please same she should so some such than that the their them then there",
    "these they this those through to too under until up us use very was we were what",
    "when where which while who whom why will with would you your yours im ill ive dont",
    "thats yeah yep ok okay lol oh hmm gonna wanna one ll re ve don didn doesn isn wasn aren",
    "won can couldn shouldn wouldn haven hasn",
  ].flatMap((line) => line.split(" ")),
);

export interface IdfTable {
  readonly documents: number;
  readonly frequencies: ReadonlyMap<string, number>;
}

export type TermVector = ReadonlyMap<string, number>;

const stem = (word: string) => {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);

  return word;
};

export const tokenize = (text: string, references: ReadonlyArray<string> = []) => [
  ...pipe(
    String.split(normalizedText(text), WORD_SEPARATOR),
    Array.filter((word) => word.length >= MIN_WORD_LENGTH && !HashSet.has(STOPWORDS, word)),
    Array.map(stem),
  ),
  ...Array.map(references, (reference) => `ref:${reference}`),
];

export const buildIdf = (documents: ReadonlyArray<ReadonlyArray<string>>): IdfTable => ({
  documents: documents.length,
  frequencies: new Map(
    Record.toEntries(
      Record.map(
        Array.groupBy(Array.flatMap(documents, Array.dedupe), (term) => term),
        (occurrences) => occurrences.length,
      ),
    ),
  ),
});

export const idfOf = (table: IdfTable, term: string) =>
  Math.log((1 + table.documents) / (1 + (table.frequencies.get(term) ?? 0))) + 1;

export const tfidfVector = (table: IdfTable, terms: ReadonlyArray<string>): TermVector => {
  const weighted = pipe(
    Array.groupBy(terms, (term) => term),
    Record.map((occurrences, term) => (1 + Math.log(occurrences.length)) * idfOf(table, term)),
    Record.toEntries,
  );
  const norm = Math.hypot(...Array.map(weighted, ([, weight]) => weight));

  return new Map(
    Array.map(weighted, ([term, weight]) => [term, norm === 0 ? 0 : weight / norm] as const),
  );
};

export const cosine = (left: TermVector, right: TermVector) => {
  const [small, large] = left.size <= right.size ? [left, right] : [right, left];

  return Array.reduce(Array.fromIterable(small), 0, (sum, [term, weight]) =>
    pipe(
      Option.fromNullable(large.get(term)),
      Option.match({ onNone: () => sum, onSome: (other) => sum + weight * other }),
    ),
  );
};
