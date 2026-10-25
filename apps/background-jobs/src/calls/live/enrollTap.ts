import type { VoiceModelVersion } from "@reintersect/effect/services";
import type { Embedding, TranscriptWord, VoiceCandidate } from "@reintersect/voice";
import type { LiveSegmentDraft } from "./types";
import type { MeetingVoices, TimedFrame, VoiceOwner } from "./voiceTypes";
import { modelKey, Persons, SpeakerEmbedding, Voiceprints } from "@reintersect/effect/services";
import {
  addsDiversity,
  CLIP_MAX_MS,
  cosine,
  isPureWindowSet,
  personScore,
  VOICE_THRESHOLDS,
} from "@reintersect/voice";
import { Array, Effect, Match, Option, pipe, Ref } from "effect";
import { appendPcm, concatPcm, EMPTY_PCM_RING, PCM_SAMPLES_PER_MS, slicePcm } from "./pcmRing";
import {
  ENROLL_MAX_PER_MEETING,
  ENROLL_PURE_WINDOWS,
  ENROLL_SPEECH_EVERY_MS,
  ENROLL_WINDOW_MAX_MS,
  ENROLL_WINDOW_MIN_MS,
  PCM_RING_MS,
  SECOND_VOICE_WINDOWS,
} from "./voiceThresholds";

export interface EnrollWindow {
  readonly startMs: number;
  readonly endMs: number;
  readonly embedding: Embedding;
  readonly pcm: Int16Array;
  readonly ownerScore: Option.Option<number>;
}

export interface EnrollState {
  readonly speechMs: number;
  readonly windows: ReadonlyArray<EnrollWindow>;
  readonly lowStreak: number;
  readonly enrolled: number;
  readonly stopped: boolean;
}

export const INITIAL_ENROLL_STATE: EnrollState = {
  speechMs: 0,
  windows: [],
  lowStreak: 0,
  enrolled: 0,
  stopped: false,
};

export type EnrollAction =
  | { readonly kind: "none" }
  | { readonly kind: "enroll"; readonly windows: Array.NonEmptyReadonlyArray<EnrollWindow> }
  | { readonly kind: "secondVoice" };

interface OwnerSamples {
  readonly key: string;
  readonly candidate: VoiceCandidate;
}

const ENROLL_MIN_OWNER_SCORE = VOICE_THRESHOLDS.live.accept + VOICE_THRESHOLDS.live.margin;

export const spokenMs = (words: ReadonlyArray<TranscriptWord>) =>
  Array.reduce(words, 0, (total, word) => total + Math.max(0, word.endMs - word.startMs));

export const enrollWindowOf = (words: ReadonlyArray<TranscriptWord>) =>
  pipe(
    Option.all({ first: Array.head(words), last: Array.last(words) }),
    Option.map(({ first, last }) => ({
      startMs: first.startMs,
      endMs: Math.min(last.endMs, first.startMs + ENROLL_WINDOW_MAX_MS),
    })),
    Option.filter(({ startMs, endMs }) => endMs - startMs >= ENROLL_WINDOW_MIN_MS),
  );

export const windowPurity = (windows: ReadonlyArray<EnrollWindow>) =>
  pipe(
    Array.flatMap(windows, (window, index) =>
      Array.map(Array.drop(windows, index + 1), (other) =>
        cosine(window.embedding, other.embedding),
      ),
    ),
    Array.reduce(1, (lowest, score) => Math.min(lowest, score)),
  );

export interface AdvanceEnrollOptions {
  readonly state: EnrollState;
  readonly window: EnrollWindow;
  readonly ownerKnown: boolean;
}

export const advanceEnroll = ({ state, window, ownerKnown }: AdvanceEnrollOptions) => {
  const low =
    ownerKnown &&
    Option.exists(window.ownerScore, (score) => score < VOICE_THRESHOLDS.live.suggest);
  const lowStreak = low ? state.lowStreak + 1 : 0;

  if (lowStreak >= SECOND_VOICE_WINDOWS) {
    return {
      state: { ...state, lowStreak, windows: [], stopped: true },
      action: { kind: "secondVoice" } satisfies EnrollAction,
    };
  }

  const windows = Array.takeRight(Array.append(state.windows, window), ENROLL_PURE_WINDOWS);
  const matchesOwner = Array.every(
    windows,
    ({ ownerScore }) =>
      !ownerKnown || Option.exists(ownerScore, (score) => score >= ENROLL_MIN_OWNER_SCORE),
  );
  const ready =
    windows.length === ENROLL_PURE_WINDOWS &&
    state.enrolled < ENROLL_MAX_PER_MEETING &&
    matchesOwner &&
    isPureWindowSet(Array.map(windows, ({ embedding }) => embedding));

  if (!(ready && Array.isNonEmptyReadonlyArray(windows))) {
    return {
      state: { ...state, lowStreak, windows },
      action: { kind: "none" } satisfies EnrollAction,
    };
  }

  return {
    state: { ...state, lowStreak, windows: [], enrolled: state.enrolled + 1 },
    action: { kind: "enroll", windows } satisfies EnrollAction,
  };
};

export interface EnrollTapOptions {
  readonly meeting: MeetingVoices;
  readonly deviceIdentity: string;
  readonly owner: VoiceOwner;
}

export const makeEnrollTap = Effect.fn("calls.live.enrollTap")(function* ({
  meeting,
  deviceIdentity,
  owner,
}: EnrollTapOptions) {
  const embedder = yield* SpeakerEmbedding;
  const voiceprints = yield* Voiceprints;
  const persons = yield* Persons;

  const ownerPersonId = yield* Effect.cached(
    Effect.gen(function* () {
      const person = yield* Match.value(owner).pipe(
        Match.discriminatorsExhaustive("kind")({
          member: ({ memberId }) => persons.ensureMemberPerson(memberId),
          guest: ({ personId }) => persons.resolve(personId),
        }),
      );

      return person.id;
    }),
  );
  const ring = yield* Ref.make(EMPTY_PCM_RING);
  const state = yield* Ref.make(INITIAL_ENROLL_STATE);
  const ownerSamples = yield* Ref.make(Option.none<OwnerSamples>());

  const ownerCandidate = Effect.fn("calls.live.enrollOwner")(function* (model: VoiceModelVersion) {
    const cached = yield* Ref.get(ownerSamples);

    if (Option.exists(cached, ({ key }) => key === modelKey(model))) {
      return Option.map(cached, (samples) => samples.candidate);
    }

    const personId = yield* ownerPersonId;
    const loaded = yield* voiceprints.loadCandidates({
      organizationId: meeting.organizationId,
      personIds: [personId],
      ...model,
    });
    const candidate = Option.getOrElse(Array.head(loaded), () => ({ personId, samples: [] }));

    yield* Ref.set(ownerSamples, Option.some({ key: modelKey(model), candidate }));

    return Option.some(candidate);
  });

  const enroll = Effect.fn("calls.live.enrollPersonal")(function* (
    windows: Array.NonEmptyReadonlyArray<EnrollWindow>,
  ) {
    const personId = yield* ownerPersonId;

    const clip = concatPcm(Array.map(windows, ({ pcm }) => pcm)).subarray(
      0,
      CLIP_MAX_MS * PCM_SAMPLES_PER_MS,
    );
    const embedded = yield* embedder.embed(clip);
    const version = { model: embedded.model, modelVersion: embedded.modelVersion };
    const existing = yield* ownerCandidate(version);
    const diverse = addsDiversity({
      sample: embedded.embedding,
      existing: Option.match(existing, { onNone: () => [], onSome: ({ samples }) => samples }),
    });

    if (!diverse) return;

    const clipKey = yield* voiceprints.putClip({
      organizationId: meeting.organizationId,
      pcm: clip,
    });

    yield* voiceprints.enroll({
      organizationId: meeting.organizationId,
      personId,
      ...version,
      embedding: embedded.embedding,
      speechMs: Math.round(embedded.speechMs),
      channel: "personal",
      source: "meeting",
      callId: meeting.callId,
      clipKey,
      clipStartMs: Math.round(Array.headNonEmpty(windows).startMs),
      clipEndMs: Math.round(Array.lastNonEmpty(windows).endMs),
      quality: windowPurity(windows),
    });
    yield* Ref.set(ownerSamples, Option.none());
  });

  const heard = Effect.fn("calls.live.enrollHeard")(function* (draft: LiveSegmentDraft) {
    const before = yield* Ref.get(state);

    if (before.stopped) return;

    const speechMs = before.speechMs + spokenMs(draft.words ?? []);

    if (speechMs < ENROLL_SPEECH_EVERY_MS) return yield* Ref.set(state, { ...before, speechMs });

    yield* Ref.set(state, { ...before, speechMs: 0 });

    const span = enrollWindowOf(draft.words ?? []);
    const pcm = yield* Effect.map(Ref.get(ring), (current) =>
      Option.flatMap(span, ({ startMs, endMs }) => slicePcm({ ring: current, startMs, endMs })),
    );

    if (Option.isNone(span) || Option.isNone(pcm)) return;

    const embedded = yield* embedder.embed(pcm.value);
    const candidate = yield* ownerCandidate({
      model: embedded.model,
      modelVersion: embedded.modelVersion,
    });
    const ownerKnown = Option.exists(candidate, ({ samples }) => samples.length > 0);
    const window: EnrollWindow = {
      ...span.value,
      embedding: embedded.embedding,
      pcm: pcm.value,
      ownerScore: Option.map(
        Option.filter(candidate, () => ownerKnown),
        (known) => personScore(embedded.embedding, known),
      ),
    };
    const advanced = advanceEnroll({ state: yield* Ref.get(state), window, ownerKnown });

    yield* Ref.set(state, advanced.state);
    yield* Match.value(advanced.action).pipe(
      Match.discriminatorsExhaustive("kind")({
        none: () => Effect.void,
        secondVoice: () => meeting.modes.secondVoice(deviceIdentity),
        enroll: ({ windows }) => enroll(windows),
      }),
    );
  });

  return {
    ownerPersonId,
    pcm: (frame: TimedFrame) =>
      Ref.update(ring, (current) => appendPcm({ ring: current, frame, keepMs: PCM_RING_MS })),
    heard: (draft: LiveSegmentDraft) =>
      heard(draft).pipe(
        Effect.catchTag("VoiceServiceError", (error) =>
          Effect.when(
            Ref.update(state, (current) => ({ ...current, stopped: true })),
            () => error.reason === "Disabled" || error.reason === "Unauthorized",
          ).pipe(
            Effect.zipRight(
              Effect.logDebug("Skipped a personal voice window", { reason: error.reason }),
            ),
          ),
        ),
        Effect.catchAll((error) => Effect.logWarning("Personal voice enrollment failed", error)),
      ),
  };
});
