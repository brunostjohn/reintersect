import type { DiarizationResult, DiarizationSegment } from "@reintersect/effect/services";
import type { ActivityTimeline, SpeakerRun, TranscriptWord } from "@reintersect/voice";
import type { MemoVoice, PlannedSegment, PlannedSpeaker, TranscriptPlan } from "./types.ts";
import { splitBySpeaker } from "@reintersect/voice";
import { Array, Number, Option, pipe } from "effect";
import {
  ACTIVITY_FRAME_MS,
  MIN_SPEAKER_RUN_MS,
  SEGMENT_MAX_MS,
  SEGMENT_PAUSE_MS,
  SEGMENT_SENTENCE_MIN_MS,
} from "./constants.ts";

const SENTENCE_END = /[.!?…]["')\]’”]*$/u;

const UNDIARIZED_SPEAKER = -1;

const frameMask = (segments: ReadonlyArray<DiarizationSegment>, frame: number) => {
  const fromMs = frame * ACTIVITY_FRAME_MS;
  const toMs = fromMs + ACTIVITY_FRAME_MS;

  return pipe(
    segments,
    Array.filter(({ startMs, endMs }) => startMs < toMs && endMs > fromMs),
    Array.map(({ speaker }) => speaker),
    Array.dedupe,
    Array.reduce(0, (mask, speaker) => mask + 2 ** speaker),
  );
};

export const activityTimeline = ({
  durationMs,
  segments,
}: Pick<DiarizationResult, "durationMs" | "segments">): ActivityTimeline => {
  const endMs = Array.reduce(segments, durationMs, (end, segment) => Math.max(end, segment.endMs));
  const frames = Math.ceil(endMs / ACTIVITY_FRAME_MS);

  return {
    startMs: 0,
    frameMs: ACTIVITY_FRAME_MS,
    masks: frames > 0 ? Array.makeBy(frames, (frame) => frameMask(segments, frame)) : [],
  };
};

const joinRuns = (first: SpeakerRun, second: SpeakerRun, speaker: number | null): SpeakerRun => ({
  speaker,
  startMs: Math.min(first.startMs, second.startMs),
  endMs: Math.max(first.endMs, second.endMs),
  words: [...first.words, ...second.words],
  text: `${first.text} ${second.text}`,
});

const weak = (run: SpeakerRun) =>
  run.speaker === null || run.endMs - run.startMs < MIN_SPEAKER_RUN_MS;

const settleRuns = (runs: ReadonlyArray<SpeakerRun>) =>
  Array.reduce(runs, Array.empty<SpeakerRun>(), (settled, run) =>
    Option.match(Array.last(settled), {
      onNone: () => [run],
      onSome: (previous) => {
        if (previous.speaker === run.speaker || weak(run)) {
          return [...Array.dropRight(settled, 1), joinRuns(previous, run, previous.speaker)];
        }

        if (settled.length === 1 && weak(previous)) return [joinRuns(previous, run, run.speaker)];

        return [...settled, run];
      },
    }),
  );

const breaksBefore = (group: ReadonlyArray<TranscriptWord>, word: TranscriptWord) =>
  Option.match(Option.all([Array.head(group), Array.last(group)]), {
    onNone: () => false,
    onSome: ([first, last]) =>
      word.startMs - last.endMs >= SEGMENT_PAUSE_MS ||
      word.endMs - first.startMs > SEGMENT_MAX_MS ||
      (last.endMs - first.startMs >= SEGMENT_SENTENCE_MIN_MS && SENTENCE_END.test(last.text)),
  });

export const wordGroups = (words: ReadonlyArray<TranscriptWord>) =>
  Array.reduce(words, Array.empty<ReadonlyArray<TranscriptWord>>(), (groups, word) =>
    Option.match(Array.last(groups), {
      onNone: () => [[word]],
      onSome: (current) =>
        breaksBefore(current, word)
          ? [...groups, [word]]
          : [...Array.dropRight(groups, 1), [...current, word]],
    }),
  );

const meanConfidence = (words: ReadonlyArray<TranscriptWord>) =>
  pipe(
    Array.filterMap(words, ({ confidence }) => Option.fromNullable(confidence)),
    Option.liftPredicate(Array.isNonEmptyReadonlyArray),
    Option.map((values) => Number.sumAll(values) / values.length),
    Option.getOrNull,
  );

const segmentOf = (words: Array.NonEmptyReadonlyArray<TranscriptWord>, speakerIndex: number) => ({
  speakerIndex,
  startMs: Array.headNonEmpty(words).startMs,
  endMs: Array.reduce(words, 0, (end, word) => Math.max(end, word.endMs)),
  text: Array.join(
    Array.map(words, ({ text }) => text.trim()),
    " ",
  ).trim(),
  confidence: meanConfidence(words),
  wordCount: words.length,
});

const memoVoices = (diarization: Option.Option<DiarizationResult>) =>
  Option.match(diarization, {
    onNone: () => Array.empty<MemoVoice>(),
    onSome: ({ speakers }) =>
      Array.map(
        speakers,
        (speaker): MemoVoice => ({
          diarizerIndex: speaker.index,
          speechMs: speaker.speechMs,
          cleanSpeechMs: speaker.cleanSpeechMs,
          embedding: speaker.embedding,
          clips: speaker.clips,
        }),
      ),
  });

export const voiceModelOf = (diarization: Option.Option<DiarizationResult>) =>
  pipe(
    diarization,
    Option.flatMap(({ speakers }) => Array.head(speakers)),
    Option.map(({ embedder }) => embedder),
  );

export interface TranscriptPlanOptions {
  readonly words: ReadonlyArray<TranscriptWord>;
  readonly diarization: Option.Option<DiarizationResult>;
}

export const transcriptPlan = ({ words, diarization }: TranscriptPlanOptions): TranscriptPlan => {
  const runs = Option.match(diarization, {
    onNone: () => splitBySpeaker({ words, timeline: { startMs: 0, frameMs: 1, masks: [] } }),
    onSome: (result) => splitBySpeaker({ words, timeline: activityTimeline(result) }),
  });
  const settled = Array.filter(settleRuns(runs), (run) => Array.isNonEmptyReadonlyArray(run.words));
  const keys = Array.dedupe(Array.map(settled, ({ speaker }) => speaker ?? UNDIARIZED_SPEAKER));
  const indexOf = (speaker: number | null) =>
    pipe(
      Array.findFirstIndex(keys, (key) => key === (speaker ?? UNDIARIZED_SPEAKER)),
      Option.getOrElse(() => 0),
    );
  const segments = pipe(
    settled,
    Array.flatMap((run) =>
      Array.filterMap(wordGroups(run.words), (group) =>
        Option.map(Option.liftPredicate(group, Array.isNonEmptyReadonlyArray), (present) =>
          segmentOf(present, indexOf(run.speaker)),
        ),
      ),
    ),
    Array.filter(({ text }) => text.length > 0),
    Array.map((segment, seq): PlannedSegment => ({ ...segment, seq })),
  );
  const voices = memoVoices(diarization);
  const speakers = Array.map(keys, (key, index): PlannedSpeaker => {
    const voice = Array.findFirst(voices, ({ diarizerIndex }) => diarizerIndex === key);
    const spokenMs = pipe(
      segments,
      Array.filter(({ speakerIndex }) => speakerIndex === index),
      Array.reduce(0, (sum, { startMs, endMs }) => sum + Math.max(0, endMs - startMs)),
    );

    return {
      index,
      speechMs: Option.match(voice, { onNone: () => spokenMs, onSome: ({ speechMs }) => speechMs }),
      voice,
    };
  });

  return {
    speakers: Array.filter(speakers, ({ index }) =>
      Array.some(segments, ({ speakerIndex }) => speakerIndex === index),
    ),
    segments,
  };
};
