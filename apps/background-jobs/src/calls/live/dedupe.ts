import type { TranscriptWord } from "@reintersect/voice";
import type { PersonalWords, PersonalWordsRecord, SpokenRun } from "./voiceTypes";
import { isEchoOfPersonalTrack } from "@reintersect/voice";
import { Array, Effect, HashMap, Option, pipe, Ref } from "effect";
import { PERSONAL_WORDS_WINDOW_MS, SPEAKING_NOW_MS } from "./voiceThresholds";

export interface PersonalTrackWords {
  readonly personId: string | null;
  readonly words: ReadonlyArray<TranscriptWord>;
}

export interface RoomEchoOptions {
  readonly run: SpokenRun;
  readonly tracks: ReadonlyArray<PersonalTrackWords>;
}

export const isRoomEcho = ({ run, tracks }: RoomEchoOptions) =>
  Array.some(tracks, ({ words }) =>
    isEchoOfPersonalTrack({
      startMs: run.startMs,
      endMs: run.endMs,
      text: run.text,
      personalWords: words,
    }),
  );

export interface SpeakingNowOptions {
  readonly tracks: ReadonlyArray<PersonalTrackWords>;
  readonly atMs: number;
}

export const personsSpeakingNow = ({ tracks, atMs }: SpeakingNowOptions) =>
  new Set(
    Array.filterMap(tracks, ({ personId, words }) =>
      pipe(
        Option.fromNullable(personId),
        Option.filter(() =>
          Array.some(
            words,
            (word) =>
              word.endMs >= atMs - SPEAKING_NOW_MS && word.startMs <= atMs + SPEAKING_NOW_MS,
          ),
        ),
      ),
    ),
  );

interface KeepRecentOptions {
  readonly words: ReadonlyArray<TranscriptWord>;
  readonly added: ReadonlyArray<TranscriptWord>;
}

const keepRecent = ({ words, added }: KeepRecentOptions) => {
  const merged = [...words, ...added];
  const newestEnd = Array.reduce(merged, 0, (latest, word) => Math.max(latest, word.endMs));

  return Array.filter(merged, (word) => word.endMs >= newestEnd - PERSONAL_WORDS_WINDOW_MS);
};

export const makePersonalWords = Effect.gen(function* () {
  const tracks = yield* Ref.make(HashMap.empty<string, PersonalTrackWords>());

  const current = Effect.map(Ref.get(tracks), (all) => Array.fromIterable(HashMap.values(all)));

  const personalWords: PersonalWords = {
    record: ({ trackSid, personId, words }: PersonalWordsRecord) =>
      Effect.when(
        Ref.update(tracks, (all) =>
          HashMap.set(all, trackSid, {
            personId,
            words: keepRecent({
              words: Option.match(HashMap.get(all, trackSid), {
                onNone: () => [],
                onSome: (known) => known.words,
              }),
              added: words,
            }),
          }),
        ),
        () => Array.isNonEmptyReadonlyArray(words),
      ).pipe(Effect.asVoid),
    forget: (trackSid) => Ref.update(tracks, HashMap.remove(trackSid)),
    echoes: (run) => Effect.map(current, (known) => isRoomEcho({ run, tracks: known })),
    speakingNow: (atMs) =>
      Effect.map(current, (known) => personsSpeakingNow({ tracks: known, atMs })),
  };

  return personalWords;
});
