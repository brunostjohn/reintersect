import type { ActivityTimeline } from "@reintersect/voice";
import type { DiarizationSession } from "#calls/live/diarizedTrack";
import type { LiveSegmentDraft } from "#calls/live/types";
import type {
  MeetingVoices,
  ObserveVoiceOptions,
  SpokenRun,
  TimedFrame,
  VoiceSlot,
} from "#calls/live/voiceTypes";
import { describe, expect, it } from "@effect/vitest";
import {
  type DiarizationEvent,
  SpeakerDiarization,
  VOICE_EMBEDDING_DIMS,
  VoiceServiceError,
} from "@reintersect/effect/services";
import { scriptedSpeakerDiarization } from "@reintersect/effect/test/voice";
import {
  Array,
  Deferred,
  Effect,
  Exit,
  Fiber,
  HashMap,
  Layer,
  Option,
  Queue,
  Ref,
  Stream,
  SubscriptionRef,
} from "effect";
import {
  attributeFinal,
  runDiarization,
  splitFinal,
  voiceIndexOf,
  withDominantVoice,
} from "#calls/live/diarizedTrack";

const DEVICE = { participantId: "participant-room", identity: "member:member-room" };

const SPEAKER_ZERO = 1;
const SPEAKER_ONE = 2;

const TIMELINE: ActivityTimeline = {
  startMs: 0,
  frameMs: 80,
  masks: [...Array.makeBy(10, () => SPEAKER_ZERO), ...Array.makeBy(10, () => SPEAKER_ONE)],
};

const DRAFT: LiveSegmentDraft = {
  trackSid: "TR_room",
  participantId: DEVICE.participantId,
  participantIdentity: DEVICE.identity,
  name: "Room",
  id: "final-1",
  startMs: 100,
  endMs: 1500,
  text: "We ship Friday, agreed",
  confidence: 0.8,
  wordCount: 4,
  final: true,
  words: [
    { startMs: 100, endMs: 300, text: "We", confidence: 0.9 },
    { startMs: 350, endMs: 600, text: "ship", confidence: 0.7 },
    { startMs: 900, endMs: 1200, text: "Friday,", confidence: 0.95 },
    { startMs: 1250, endMs: 1500, text: "agreed", confidence: 0.85 },
  ],
};

const voiceOf = ({ voiceIndex }: VoiceSlot) => ({
  participantId: `participant-voice-${voiceIndex}`,
  participantIdentity: `voice:${DEVICE.participantId}:${voiceIndex}`,
  name: voiceIndex === 8 ? "Nadia" : `Voice ${voiceIndex + 1}`,
  memberId: voiceIndex === 8 ? "member-nadia" : null,
});

interface FakeMeetingOptions {
  readonly echoes?: (run: SpokenRun) => boolean;
  readonly observed?: ObserveVoiceOptions[];
  readonly allocated?: string[];
  readonly generation?: number;
  readonly timelineOriginMs?: number;
}

const fakeMeeting = ({
  echoes = () => false,
  observed = [],
  allocated = [],
  generation = 0,
  timelineOriginMs = 0,
}: FakeMeetingOptions = {}) =>
  ({
    enabled: true,
    evalCapture: false,
    organizationId: "org-1",
    callId: "call-1",
    timelineOriginMs,
    modes: {
      register: () => Effect.void,
      secondVoice: () => Effect.void,
      leave: () => Effect.void,
      isMulti: () => Effect.succeed(true),
      becameMulti: () => Effect.void,
      snapshot: Effect.succeed([]),
      changes: Stream.empty,
    },
    words: {
      record: () => Effect.void,
      forget: () => Effect.void,
      echoes: (run) => Effect.succeed(echoes(run)),
      speakingNow: () => Effect.succeed(new Set<string>()),
    },
    speakers: {
      voiceFor: (slot) => Effect.succeedSome(voiceOf(slot)),
      known: (slot) =>
        Effect.succeed(Option.liftPredicate(voiceOf(slot), () => slot.voiceIndex === 8)),
      observe: (options) => Effect.sync(() => void observed.push(options)),
    },
    candidates: {
      forModel: () => Effect.succeed({ persons: HashMap.empty(), candidates: [] }),
      widen: () => Effect.succeed({ persons: HashMap.empty(), candidates: [] }),
      refresh: Effect.void,
    },
    generations: {
      next: (deviceParticipantId) =>
        Effect.sync(() => {
          allocated.push(deviceParticipantId);

          return generation;
        }),
    },
  }) satisfies MeetingVoices;

const sessionAt = (generation: number) =>
  Effect.map(
    SubscriptionRef.make(TIMELINE),
    (timeline): Option.Option<DiarizationSession> => Option.some({ generation, timeline }),
  );

const EMBEDDING = Array.makeBy(VOICE_EMBEDDING_DIMS, (index) => (index === 0 ? 1 : 0));

describe("room track split", () => {
  it("numbers voices by stream generation", () => {
    expect([voiceIndexOf(0, 3), voiceIndexOf(1, 0), voiceIndexOf(2, 7)]).toStrictEqual([3, 8, 23]);
  });

  it("splits a final's words into one run per speaker", () => {
    const runs = splitFinal({ draft: DRAFT, timeline: TIMELINE });

    expect(Array.map(runs, ({ speaker, text }) => ({ speaker, text }))).toStrictEqual([
      { speaker: 0, text: "We ship" },
      { speaker: 1, text: "Friday, agreed" },
    ]);
    expect(splitFinal({ draft: { ...DRAFT, words: [] }, timeline: TIMELINE })).toMatchObject([
      { speaker: 0, text: "We ship Friday, agreed" },
    ]);
  });

  it.effect("writes each speaker's run as its own segment on that voice", () =>
    Effect.gen(function* () {
      const session = yield* sessionAt(1);

      const drafts = yield* attributeFinal({
        meeting: fakeMeeting(),
        device: DEVICE,
        draft: DRAFT,
        session,
      });

      expect(
        Array.map(drafts, ({ id, participantId, participantIdentity, name, memberId, text }) => ({
          id,
          participantId,
          participantIdentity,
          name,
          memberId,
          text,
        })),
      ).toStrictEqual([
        {
          id: "final-1",
          participantId: "participant-voice-8",
          participantIdentity: "voice:participant-room:8",
          name: "Nadia",
          memberId: "member-nadia",
          text: "We ship",
        },
        {
          id: expect.not.stringMatching(/^final-1$/u),
          participantId: "participant-voice-9",
          participantIdentity: "voice:participant-room:9",
          name: "Voice 10",
          memberId: null,
          text: "Friday, agreed",
        },
      ]);
      expect(drafts[0]).toMatchObject({ startMs: 100, endMs: 600, wordCount: 2 });
      expect(drafts[0]?.confidence).toBeCloseTo(0.8);
    }),
  );

  it.effect("drops a run that echoes a personal track and keeps the device without a stream", () =>
    Effect.gen(function* () {
      const session = yield* sessionAt(1);

      const deduped = yield* attributeFinal({
        meeting: fakeMeeting({ echoes: ({ text }) => text.includes("agreed") }),
        device: DEVICE,
        draft: DRAFT,
        session,
      });
      const unsplit = yield* attributeFinal({
        meeting: fakeMeeting(),
        device: DEVICE,
        draft: DRAFT,
        session: Option.none(),
      });

      expect(
        Array.map(deduped, ({ participantId, text }) => ({ participantId, text })),
      ).toStrictEqual([{ participantId: "participant-voice-8", text: "We ship" }]);
      expect(Array.map(unsplit, ({ id, participantId }) => ({ id, participantId }))).toStrictEqual([
        { id: "final-1", participantId: DEVICE.participantId },
      ]);
    }),
  );

  it.effect("publishes an interim under the dominant voice it already knows", () =>
    Effect.gen(function* () {
      const session = yield* sessionAt(1);
      const interim = { ...DRAFT, final: false, startMs: 100, endMs: 600 };

      const known = yield* withDominantVoice({
        meeting: fakeMeeting(),
        device: DEVICE,
        draft: interim,
        session,
      });
      const unknown = yield* withDominantVoice({
        meeting: fakeMeeting(),
        device: DEVICE,
        draft: { ...interim, startMs: 900, endMs: 1500 },
        session,
      });

      expect(known).toMatchObject({
        participantIdentity: "voice:participant-room:8",
        name: "Nadia",
      });
      expect(unknown).toMatchObject({ participantIdentity: DEVICE.identity, name: "Room" });
    }),
  );
});

describe("room diarization stream", () => {
  it.effect("identifies each embedding under the stream's generation and model", () => {
    const observed: ObserveVoiceOptions[] = [];
    const allocated: string[] = [];

    return Effect.gen(function* () {
      const frames = yield* Queue.dropping<TimedFrame>(10);
      const current = yield* Ref.make(Option.none<DiarizationSession>());

      yield* runDiarization({
        meeting: fakeMeeting({ observed, allocated, generation: 2 }),
        device: DEVICE,
        frames,
        current,
        ended: Effect.never,
      });

      expect(
        Array.map(observed, ({ voiceIndex, cleanSpeechMs, model }) => ({
          voiceIndex,
          cleanSpeechMs,
          model,
        })),
      ).toStrictEqual([
        {
          voiceIndex: 17,
          cleanSpeechMs: 3000,
          model: { model: "wespeaker-resnet34-lm", modelVersion: "f0c48c2" },
        },
      ]);
      expect(allocated).toStrictEqual([DEVICE.participantId]);
      expect(yield* Ref.get(current)).toStrictEqual(Option.none());
    }).pipe(
      Effect.provide(
        scriptedSpeakerDiarization({
          streams: [
            Exit.succeed({
              events: [
                {
                  type: "ready",
                  diarizer: "nemotron-3-diarization@f667ed7",
                  embedder: { model: "wespeaker-resnet34-lm", modelVersion: "f0c48c2" },
                  latencyMs: 1040,
                },
                { type: "activity", startMs: 0, frameMs: 80, masks: [2, 2, 2] },
                {
                  type: "embedding",
                  speaker: 1,
                  embedding: EMBEDDING,
                  cleanSpeechMs: 3000,
                  atMs: 3200,
                },
              ],
            }),
          ],
        }),
      ),
    );
  });

  it.effect("places what the room heard before the call's timeline at its start", () => {
    const observed: ObserveVoiceOptions[] = [];
    const events: ReadonlyArray<DiarizationEvent> = [
      {
        type: "ready",
        diarizer: "nemotron-3-diarization@f667ed7",
        embedder: { model: "wespeaker-resnet34-lm", modelVersion: "f0c48c2" },
        latencyMs: 1040,
      },
      { type: "activity", startMs: 0, frameMs: 80, masks: [2, 2, 2] },
      { type: "embedding", speaker: 1, embedding: EMBEDDING, cleanSpeechMs: 3000, atMs: 0 },
    ];

    return Effect.gen(function* () {
      const heard = yield* Deferred.make<void>();
      const frames = yield* Queue.dropping<TimedFrame>(10);
      const current = yield* Ref.make(Option.none<DiarizationSession>());

      const diarization = Layer.succeed(SpeakerDiarization, {
        warm: Effect.void,
        diarize: () => Effect.dieMessage("Only the stream is used here"),
        stream: () =>
          Effect.succeed({
            send: () => Effect.asVoid(Deferred.succeed(heard, undefined)),
            finish: Effect.void,
            events: Stream.fromEffect(Deferred.await(heard)).pipe(
              Stream.flatMap(() => Stream.fromIterable(events)),
              Stream.concat(Stream.never),
            ),
          }),
      });

      const running = yield* runDiarization({
        meeting: fakeMeeting({ observed, timelineOriginMs: 10_000 }),
        device: DEVICE,
        frames,
        current,
        ended: Effect.never,
      }).pipe(Effect.provide(diarization), Effect.fork);
      const opened = yield* Ref.get(current).pipe(
        Effect.zipLeft(Effect.yieldNow()),
        Effect.repeat({
          until: (found: Option.Option<DiarizationSession>) => Option.isSome(found),
        }),
      );
      const session = yield* opened;

      yield* Queue.offer(frames, { atMs: -1500, wallMs: 8500, pcm: new Int16Array(1600) });

      const timeline = yield* session.timeline.changes.pipe(
        Stream.filter(({ masks }) => masks.length > 0),
        Stream.runHead,
      );

      yield* Effect.forEach(Array.range(1, 25), () => Effect.yieldNow(), { discard: true });
      yield* Fiber.interrupt(running);

      expect(Option.map(timeline, ({ startMs }) => startMs)).toStrictEqual(Option.some(0));
      expect(Array.map(observed, ({ atMs }) => atMs)).toStrictEqual([0]);
    });
  });

  it.effect("fails with the voice service error so the track keeps its device name", () =>
    Effect.gen(function* () {
      const frames = yield* Queue.dropping<TimedFrame>(10);
      const current = yield* Ref.make(Option.none<DiarizationSession>());

      const error = yield* runDiarization({
        meeting: fakeMeeting(),
        device: DEVICE,
        frames,
        current,
        ended: Effect.never,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "VoiceServiceError", reason: "Overloaded" });
      expect(yield* Ref.get(current)).toStrictEqual(Option.none());
    }).pipe(
      Effect.provide(
        scriptedSpeakerDiarization({
          streams: [
            Exit.succeed({
              events: [],
              failure: new VoiceServiceError({ reason: "Overloaded", message: "busy" }),
            }),
          ],
        }),
      ),
    ),
  );
});
