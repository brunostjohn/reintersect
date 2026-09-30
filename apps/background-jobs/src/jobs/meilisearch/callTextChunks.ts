import { Array, Option, pipe, String } from "effect";

export const CALL_TEXT_CHUNK_WORDS = 100;

export const CALL_TEXT_CHUNK_OVERLAP_WORDS = 12;

export interface CallTextSource {
  readonly key: number;
  readonly startMs: number;
  readonly text: string;
}

export interface CallTextChunk {
  readonly key: number;
  readonly part: number;
  readonly startMs: number;
  readonly text: string;
}

interface ChunkUnit {
  readonly key: number;
  readonly part: number;
  readonly startMs: number;
  readonly words: ReadonlyArray<string>;
}

const wordsOf = (text: string) => Array.filter(String.split(text, /\s+/u), String.isNonEmpty);

const unitsOf = ({ key, startMs, text }: CallTextSource) =>
  Array.map(Array.chunksOf(wordsOf(text), CALL_TEXT_CHUNK_WORDS), (words, part) => ({
    key,
    part,
    startMs,
    words,
  }));

const packUnits = (units: ReadonlyArray<ChunkUnit>) =>
  Array.reduce(units, Array.empty<ChunkUnit>(), (chunks, unit) =>
    pipe(
      Array.last(chunks),
      Option.filter(({ words }) => words.length + unit.words.length <= CALL_TEXT_CHUNK_WORDS),
      Option.match({
        onNone: () => Array.append(chunks, unit),
        onSome: (last) =>
          Array.append(Array.dropRight(chunks, 1), {
            ...last,
            words: [...last.words, ...unit.words],
          }),
      }),
    ),
  );

const joinedText = (sources: ReadonlyArray<CallTextSource>) =>
  pipe(
    Array.map(sources, ({ text }) => text.trim()),
    Array.filter(String.isNonEmpty),
    Array.join(" "),
  );

const withOverlap = (chunk: ChunkUnit, previous: Option.Option<ChunkUnit>) => {
  const overlap = Option.match(previous, {
    onNone: () => Array.empty<string>(),
    onSome: ({ words }) => Array.takeRight(words, CALL_TEXT_CHUNK_OVERLAP_WORDS),
  });

  return [...overlap, ...chunk.words].join(" ");
};

export const chunkCallText = (sources: ReadonlyArray<CallTextSource>) => {
  const packed = packUnits(Array.flatMap(sources, unitsOf));
  const whole = packed.length === 1;

  return Array.map(
    packed,
    (chunk, index): CallTextChunk => ({
      key: chunk.key,
      part: chunk.part,
      startMs: chunk.startMs,
      text: whole ? joinedText(sources) : withOverlap(chunk, Array.get(packed, index - 1)),
    }),
  );
};
