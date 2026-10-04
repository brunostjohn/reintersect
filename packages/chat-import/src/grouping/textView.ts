import type { ChannelFeatures, GroupingChannel } from "./types.ts";
import { Array, Option, pipe } from "effect";
import { truncate } from "#proposal/text";
import { meaningfulCategory } from "./categories.ts";
import {
  averageNeighborLists,
  countTerms,
  documentFrequencies,
  neighborListsByChannel,
  neighborRanking,
  sparseCosineNeighbors,
} from "./graph.ts";
import { tokenizeChannelName } from "./tokens.ts";

const EMBEDDING_TEXT_MAX_LENGTH = 512;

const MIN_WORD_LENGTH = 2;

const LANES = 4;

const WORD_SEPARATOR = /[^\p{L}\p{N}]+/u;

export const STOPWORDS: ReadonlySet<string> = new Set(
  [
    "about above after again all also am an and any are as at be been before being below",
    "between both but by can could did do does doing down during each etc few for from",
    "further get had has have having he her here hers him his how if in into is it its",
    "just let like me more most my no nor not of off on once only or other our ours out",
    "over own please same she should so some such than that the their them then there",
    "these they this those through to too under until up us use very was we were what",
    "when where which while who whom why will with would you your yours",
  ].flatMap((line) => line.split(" ")),
);

const isContentWord = (word: string) => word.length >= MIN_WORD_LENGTH && !STOPWORDS.has(word);

const categoryTokens = (channel: GroupingChannel) =>
  Option.match(meaningfulCategory(channel.categoryName), {
    onNone: () => Array.empty<string>(),
    onSome: (category) => Array.filter(tokenizeChannelName(category).tokens, isContentWord),
  });

export const embeddingText = (feature: ChannelFeatures) =>
  pipe(
    [
      Array.isNonEmptyReadonlyArray(feature.tokens)
        ? feature.tokens.join(" ")
        : feature.channel.name,
      feature.channel.topic,
      feature.channel.purpose,
      categoryTokens(feature.channel).join(" "),
    ],
    Array.map((part) => part.replace(/\s+/g, " ").trim()),
    Array.filter((part) => part.length > 0),
    Array.join(". "),
    (text) => truncate(text, EMBEDDING_TEXT_MAX_LENGTH),
  );

export interface CosineNeighborsOptions {
  readonly size: number;
  readonly indexes: ReadonlyArray<number>;
  readonly vectors: ReadonlyArray<ReadonlyArray<number>>;
  readonly k: number;
}

const unitVector = (width: number) => (vector: ReadonlyArray<number>) => {
  const norm = Math.hypot(...vector);
  const unit = new Float64Array(width);

  if (norm > 0) unit.set(Array.map(vector, (value) => value / norm));

  return unit;
};

const laneDot = (width: number) => {
  const offsets = globalThis.Array.from({ length: width / LANES }, (_, lane) => lane * LANES);

  return (left: Float64Array, right: Float64Array) =>
    offsets.reduce(
      (sum, offset) =>
        sum +
        (left[offset] * right[offset] +
          left[offset + 1] * right[offset + 1] +
          (left[offset + 2] * right[offset + 2] + left[offset + 3] * right[offset + 3])),
      0,
    );
};

export const cosineNeighbors = (options: CosineNeighborsOptions) => {
  const { size, indexes, vectors, k } = options;
  const widest = Array.reduce(vectors, 0, (wide, vector) => Math.max(wide, vector.length));
  const width = Math.ceil(widest / LANES) * LANES;
  const units = Array.map(vectors, unitVector(width));
  const dot = laneDot(width);
  const rankings = Array.map(indexes, () => neighborRanking(k));
  const positions = Array.map(indexes, (_, position) => position);

  for (const position of positions) {
    for (const other of positions) {
      if (other <= position) continue;

      const weight = Math.min(1, dot(units[position], units[other]));

      rankings[position].offer(indexes[other], weight);
      rankings[other].offer(indexes[position], weight);
    }
  }

  const lists = Array.map(rankings, (ranking) => ranking.ranked());

  return neighborListsByChannel(size, new Map(Array.zip(indexes, lists)));
};

export interface TfidfNeighborsOptions {
  readonly size: number;
  readonly indexes: ReadonlyArray<number>;
  readonly features: ReadonlyArray<ChannelFeatures>;
  readonly k: number;
}

const textWords = (text: string) =>
  Array.filter(text.toLowerCase().split(WORD_SEPARATOR), isContentWord);

export const tfidfNeighbors = (options: TfidfNeighborsOptions) => {
  const { size, indexes, features, k } = options;

  const documents = Array.map(indexes, (index) => {
    const { tokens, channel } = features[index];

    return countTerms([
      ...tokens,
      ...categoryTokens(channel),
      ...textWords(channel.topic),
      ...textWords(channel.purpose),
    ]);
  });

  const frequencies = documentFrequencies(Array.map(documents, (counts) => counts.keys()));
  const idf = (term: string) => Math.log(indexes.length / (frequencies.get(term) ?? 1));

  const vectors = Array.map(documents, (counts) =>
    Array.reduce(counts, new Map<string, number>(), (vector, [term, count]) =>
      vector.set(term, count * idf(term)),
    ),
  );

  return sparseCosineNeighbors({ size, indexes, vectors, k });
};

const meanCentered = (vectors: ReadonlyArray<ReadonlyArray<number>>) => {
  const width = Array.reduce(vectors, 0, (wide, vector) => Math.max(wide, vector.length));
  const mean = new Float64Array(width);

  for (const vector of vectors) {
    vector.forEach((value, dimension) => {
      mean[dimension] += value / vectors.length;
    });
  }

  return Array.map(vectors, (vector) =>
    Array.makeBy(width, (dimension) => (vector[dimension] ?? 0) - mean[dimension]),
  );
};

export interface BlendedTextNeighborsOptions extends TfidfNeighborsOptions {
  readonly vectors: ReadonlyArray<ReadonlyArray<number>>;
}

export const blendedTextNeighbors = (options: BlendedTextNeighborsOptions) => {
  const { size, indexes, features, vectors, k } = options;

  return averageNeighborLists({
    size,
    views: [
      tfidfNeighbors({ size, indexes, features, k }),
      cosineNeighbors({ size, indexes, vectors: meanCentered(vectors), k }),
    ],
    k,
  });
};
