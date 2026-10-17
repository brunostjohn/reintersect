import { Array, Option } from "effect";

export const WORD_FADE_MS = 500;

export const STREAM_FRAME_MS = 50;

export const ARRIVAL_GRID_MS = 100;

const WORDS = /\S+\s*|\s+/gu;

export interface FadeRun {
  readonly text: string;
  readonly arrivedAt: number | undefined;
}

export const wordsOf = (text: string) => text.match(WORDS) ?? [];

export const arrivalStamp = (now: number) => now - (now % ARRIVAL_GRID_MS);

export const withArrivals = (arrivals: readonly number[], count: number, now: number) =>
  count > arrivals.length
    ? [...arrivals, ...Array.makeBy(count - arrivals.length, () => now)]
    : arrivals;

interface FadeRunsOptions {
  readonly words: readonly string[];
  readonly arrivals: readonly number[];
  readonly now: number;
}

const groupTail = (words: readonly string[], arrivals: readonly number[]) =>
  Array.reduce(words, Array.empty<FadeRun>(), (runs, word, index) => {
    const arrivedAt = arrivals[index];
    const last = runs.at(-1);

    return last !== undefined && last.arrivedAt === arrivedAt
      ? [...runs.slice(0, -1), { arrivedAt, text: `${last.text}${word}` }]
      : [...runs, { arrivedAt, text: word }];
  });

export const fadeRuns = ({ words, arrivals, now }: FadeRunsOptions) => {
  const start = Array.findFirstIndex(
    words,
    (_, index) => now - (arrivals[index] ?? Number.NEGATIVE_INFINITY) < WORD_FADE_MS,
  );

  return Option.match(start, {
    onNone: (): FadeRun[] => [{ text: words.join(""), arrivedAt: undefined }],
    onSome: (index) => [
      ...(index === 0 ? [] : [{ text: words.slice(0, index).join(""), arrivedAt: undefined }]),
      ...groupTail(words.slice(index), arrivals.slice(index)),
    ],
  });
};

export const fadeProgress = (arrivedAt: number, now: number) =>
  Math.min(1, Math.max(0, (now - arrivedAt) / WORD_FADE_MS));

export const isFading = (arrivals: readonly number[], now: number) =>
  arrivals.some((arrivedAt) => now - arrivedAt < WORD_FADE_MS);
