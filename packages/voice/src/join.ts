import type {
  ActivityTimeline,
  DominantSpeakerOptions,
  MajoritySpeakerOptions,
  SplitBySpeakerOptions,
  TranscriptWord,
} from "./types.ts";
import { Array, Option, Order, pipe } from "effect";
import { SPEAKER_INHERIT_GAP_MS } from "#constants";

interface SpeakerWeight {
  readonly speaker: number;
  readonly weight: number;
}

interface AttributedWord {
  readonly word: TranscriptWord;
  readonly speaker: number | null;
}

const heaviestFirst = Order.combine(
  Order.reverse(Order.mapInput(Order.number, (entry: SpeakerWeight) => entry.weight)),
  Order.mapInput(Order.number, (entry: SpeakerWeight) => entry.speaker),
);

const heaviestSpeaker = (weights: ReadonlyArray<SpeakerWeight>) =>
  pipe(
    weights,
    Array.map(({ speaker }) => speaker),
    Array.dedupe,
    Array.map((speaker) => ({
      speaker,
      weight: pipe(
        weights,
        Array.filter((entry) => entry.speaker === speaker),
        Array.reduce(0, (sum, entry) => sum + entry.weight),
      ),
    })),
    Array.filter(({ weight }) => weight > 0),
    Array.sort(heaviestFirst),
    Array.head,
    Option.map(({ speaker }) => speaker),
    Option.getOrNull,
  );

const activeSpeakers = (mask: number) =>
  mask > 0
    ? Array.filter(
        Array.range(0, Math.floor(Math.log2(mask))),
        (bit) => Math.floor(mask / 2 ** bit) % 2 === 1,
      )
    : [];

const zeros = (count: number) => (count > 0 ? Array.makeBy(count, () => 0) : []);

export const appendActivity = (timeline: ActivityTimeline, chunk: ActivityTimeline) => {
  if (timeline.masks.length === 0) return chunk;

  if (chunk.frameMs !== timeline.frameMs) {
    throw new Error(
      `Activity frames must match, got ${chunk.frameMs} ms frames for a ${timeline.frameMs} ms timeline`,
    );
  }

  const offset = Math.round((chunk.startMs - timeline.startMs) / timeline.frameMs);

  return {
    ...timeline,
    masks: [
      ...Array.take(timeline.masks, offset),
      ...zeros(offset - timeline.masks.length),
      ...Array.drop(chunk.masks, -offset),
      ...Array.drop(timeline.masks, offset + chunk.masks.length),
    ],
  };
};

export const dominantSpeaker = ({ timeline, startMs, endMs }: DominantSpeakerOptions) => {
  const first = Math.max(0, Math.floor((startMs - timeline.startMs) / timeline.frameMs));
  const last = Math.max(first, Math.ceil((endMs - timeline.startMs) / timeline.frameMs) - 1);

  return pipe(
    timeline.masks.slice(first, last + 1),
    Array.flatMap((mask) => Array.map(activeSpeakers(mask), (speaker) => ({ speaker, weight: 1 }))),
    heaviestSpeaker,
  );
};

const inherited = (previous: Option.Option<AttributedWord>, word: TranscriptWord) =>
  pipe(
    previous,
    Option.filter((prior) => word.startMs - prior.word.endMs < SPEAKER_INHERIT_GAP_MS),
    Option.flatMap((prior) => Option.fromNullable(prior.speaker)),
  );

const toRun = (group: Array.NonEmptyReadonlyArray<AttributedWord>) => {
  const words = Array.map(group, ({ word }) => word);
  const first = Array.headNonEmpty(words);

  return {
    speaker: Array.headNonEmpty(group).speaker,
    startMs: first.startMs,
    endMs: Array.reduce(words, first.endMs, (end, word) => Math.max(end, word.endMs)),
    words,
    text: Array.join(
      Array.map(words, (word) => word.text),
      " ",
    ),
  };
};

export const splitBySpeaker = ({ words, timeline }: SplitBySpeakerOptions) => {
  const attributed = pipe(
    Array.scan(words, Option.none<AttributedWord>(), (previous, word) =>
      Option.some({
        word,
        speaker: pipe(
          Option.fromNullable(
            dominantSpeaker({ timeline, startMs: word.startMs, endMs: word.endMs }),
          ),
          Option.orElse(() => inherited(previous, word)),
          Option.getOrNull,
        ),
      }),
    ),
    Array.getSomes,
  );

  return Array.match(attributed, {
    onEmpty: () => [],
    onNonEmpty: (present) =>
      Array.map(
        Array.groupWith(present, (left, right) => left.speaker === right.speaker),
        toRun,
      ),
  });
};

export const majoritySpeaker = ({ startMs, endMs, spans }: MajoritySpeakerOptions) =>
  heaviestSpeaker(
    Array.map(spans, (span) => ({
      speaker: span.speaker,
      weight: Math.max(0, Math.min(endMs, span.endMs) - Math.max(startMs, span.startMs)),
    })),
  );
