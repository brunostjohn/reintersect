import type { LiveSegmentDraft, RoomSession } from "#calls/live/types";
import type { MeetingVoices, PersonalWordsRecord, VoiceOwner } from "#calls/live/voiceTypes";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  Persons,
  S3Service,
  SpeakerDiarization,
  SpeakerEmbeddingDisabled,
  VOICE_EMBEDDING_DIMS,
  Voiceprints,
  VoiceServiceError,
} from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { scriptedSpeakerDiarization } from "@reintersect/effect/test/voice";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import {
  Array,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  HashMap,
  Layer,
  Option,
  Stream,
  TestClock,
} from "effect";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";
import { makePersonalWords } from "#calls/live/dedupe";
import { makeMeetingSpeakers } from "#calls/live/meetingSpeakers";
import { makeSpeakerCandidates } from "#calls/live/speakerCandidates";
import { makeTrackModes } from "#calls/live/trackMode";
import { makeTrackVoice, voicedPass } from "#calls/live/trackVoice";
import { makeVoiceGenerations } from "#calls/live/voiceGenerations";

const TRACK = {
  trackSid: "TR_room",
  participantId: "participant-room",
  participantIdentity: "member:member-room",
  name: "Room",
};

const FINAL: LiveSegmentDraft = {
  ...TRACK,
  id: "final-1",
  startMs: 100,
  endMs: 1500,
  text: "We ship Friday",
  confidence: 0.9,
  wordCount: 3,
  final: true,
  words: [
    { startMs: 100, endMs: 400, text: "We", confidence: 0.9 },
    { startMs: 500, endMs: 900, text: "ship", confidence: 0.9 },
    { startMs: 1000, endMs: 1500, text: "Friday", confidence: 0.9 },
  ],
};

const EMBEDDING = Array.makeBy(VOICE_EMBEDDING_DIMS, (index) => (index === 0 ? 1 : 0));

const s3Layer = Layer.succeed(S3Service, {
  uploadFile: () => Effect.void,
  deleteFiles: () => Effect.void,
} as never);

const fakeSession: RoomSession = {
  events: Stream.empty,
  publish: () => Effect.void,
  remoteIdentities: Effect.succeed([]),
};

const roomMeeting = {
  enabled: true,
  evalCapture: false,
  organizationId: "org-1",
  callId: "call-1",
  timelineOriginMs: 0,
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
    echoes: () => Effect.succeed(false),
    speakingNow: () => Effect.succeed(new Set<string>()),
  },
  speakers: {
    voiceFor: () => Effect.succeedNone,
    known: () => Effect.succeedNone,
    observe: () => Effect.void,
  },
  candidates: {
    forModel: () => Effect.succeed({ persons: HashMap.empty(), candidates: [] }),
    widen: () => Effect.succeed({ persons: HashMap.empty(), candidates: [] }),
    refresh: Effect.void,
  },
  generations: { next: () => Effect.succeed(0) },
} satisfies MeetingVoices;

const unavailableDiarization = (opened: { count: number }) => {
  const down = Effect.suspend(() => {
    opened.count += 1;

    return Effect.fail(new VoiceServiceError({ reason: "Unavailable", message: "down" }));
  });

  return Layer.succeed(SpeakerDiarization, {
    warm: Effect.void,
    diarize: () => down,
    stream: () => down,
  });
};

const idleThenSilent = (opened: { count: number }) =>
  Layer.succeed(SpeakerDiarization, {
    warm: Effect.void,
    diarize: () => Effect.dieMessage("diarize is not part of this test"),
    stream: () =>
      Effect.sync(() => {
        opened.count += 1;

        return {
          send: () => Effect.void,
          finish: Effect.void,
          events:
            opened.count === 1
              ? Stream.fail(new VoiceServiceError({ reason: "Idle", message: "No audio" }))
              : Stream.never,
        };
      }),
  });

const liveMeeting = (callId: string) =>
  Effect.gen(function* () {
    const words = yield* makePersonalWords;
    const candidates = yield* makeSpeakerCandidates({
      callId,
      organizationId: REINTERSECT_ORG_ID,
      teamId: Option.none(),
    });

    return {
      enabled: true,
      evalCapture: false,
      organizationId: REINTERSECT_ORG_ID,
      callId,
      timelineOriginMs: 0,
      modes: yield* makeTrackModes,
      words,
      speakers: yield* makeMeetingSpeakers({ callId, session: fakeSession, candidates, words }),
      candidates,
      generations: yield* makeVoiceGenerations(callId),
    } satisfies MeetingVoices;
  });

const subscribeRoom = (meeting: MeetingVoices) =>
  Effect.gen(function* () {
    const ended = yield* Deferred.make<void>();
    const voice = yield* makeTrackVoice({
      meeting,
      track: {
        trackSid: "TR_room",
        participantId: `${meeting.callId}-member`,
        participantIdentity: `member:${BRUNO_MEMBER_ID}`,
        name: "Bruno",
      },
      owner: Option.none(),
      roomDevice: true,
      publishInterim: () => Effect.void,
      write: () => Effect.void,
    });

    yield* voice.during(ended);
  }).pipe(Effect.scoped);

const personalWordsPersons = (owner: Option.Option<VoiceOwner>) => {
  const recorded: PersonalWordsRecord[] = [];
  const meeting = {
    ...roomMeeting,
    modes: { ...roomMeeting.modes, isMulti: () => Effect.succeed(false) },
    words: {
      ...roomMeeting.words,
      record: (options: PersonalWordsRecord) => Effect.sync(() => void recorded.push(options)),
    },
  } satisfies MeetingVoices;

  return Effect.gen(function* () {
    const voice = yield* makeTrackVoice({
      meeting,
      track: TRACK,
      owner,
      roomDevice: false,
      publishInterim: () => Effect.void,
      write: () => Effect.void,
    });

    yield* voice.onResult(FINAL);

    return Array.map(recorded, ({ personId }) => personId);
  }).pipe(
    Effect.scoped,
    Effect.provide(
      Layer.mergeAll(
        unavailableDiarization({ count: 0 }),
        SpeakerEmbeddingDisabled,
        s3Layer,
        RedisTestLayer,
        Layer.succeed(Persons, {
          ensureMemberPerson: (memberId: string) => Effect.succeed({ id: `person-${memberId}` }),
          resolve: (personId: string) => Effect.succeed({ id: personId }),
        } as never),
        Layer.succeed(Voiceprints, {} as never),
      ),
    ),
  );
};

const heardOneVoice = Exit.succeed({
  events: [
    {
      type: "ready" as const,
      diarizer: "nemotron-3-diarization@f667ed7",
      embedder: { model: "wespeaker-resnet34-lm", modelVersion: "f0c48c2" },
      latencyMs: 1040,
    },
    {
      type: "embedding" as const,
      speaker: 0,
      embedding: EMBEDDING,
      cleanSpeechMs: 3000,
      atMs: 3200,
    },
  ],
});

describe("track voice", () => {
  it.scoped("keeps writing room finals under the device while the voice service is down", () => {
    const written: LiveSegmentDraft[] = [];
    const interims: LiveSegmentDraft[] = [];
    const opened = { count: 0 };

    return Effect.gen(function* () {
      const voice = yield* makeTrackVoice({
        meeting: roomMeeting,
        track: TRACK,
        owner: Option.none(),
        roomDevice: true,
        publishInterim: (draft) => Effect.sync(() => void interims.push(draft)),
        write: (draft) => Effect.sync(() => void written.push(draft)),
      });
      const pass = yield* voicedPass({
        voice,
        transcribe: voice
          .onResult({ ...FINAL, final: false })
          .pipe(
            Effect.zipRight(voice.onResult(FINAL)),
            Effect.zipRight(Effect.sleep(Duration.seconds(10))),
          ),
      }).pipe(Effect.fork);

      yield* TestClock.adjust(Duration.minutes(1));
      yield* Fiber.join(pass);

      expect(
        Array.map(written, ({ id, participantIdentity, text }) => ({
          id,
          participantIdentity,
          text,
        })),
      ).toStrictEqual([
        { id: FINAL.id, participantIdentity: TRACK.participantIdentity, text: FINAL.text },
      ]);
      expect(Array.map(interims, ({ id, final }) => ({ id, final }))).toStrictEqual([
        { id: FINAL.id, final: false },
        { id: FINAL.id, final: true },
      ]);
      expect(opened.count).toBeGreaterThan(1);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          unavailableDiarization(opened),
          SpeakerEmbeddingDisabled,
          s3Layer,
          RedisTestLayer,
          Layer.succeed(Persons, {} as never),
          Layer.succeed(Voiceprints, {} as never),
        ),
      ),
    );
  });

  it.scoped("reopens a room stream that went idle only once audio resumes", () => {
    const opened = { count: 0 };

    return Effect.gen(function* () {
      const ended = yield* Deferred.make<void>();
      const voice = yield* makeTrackVoice({
        meeting: { ...roomMeeting, callId: createId() },
        track: TRACK,
        owner: Option.none(),
        roomDevice: true,
        publishInterim: () => Effect.void,
        write: () => Effect.void,
      });
      const diarizing = yield* Effect.fork(voice.during(ended));

      yield* TestClock.adjust(Duration.minutes(1));

      expect(opened.count).toBe(1);

      yield* Stream.runDrain(
        voice.audio(Stream.make({ atMs: 0, wallMs: 0, pcm: new Int16Array(1600) })),
      );
      yield* TestClock.adjust(Duration.seconds(1));
      yield* TestClock.adjust(Duration.seconds(1));

      expect(opened.count).toBe(2);

      yield* Deferred.succeed(ended, undefined);
      yield* TestClock.adjust(Duration.seconds(10));
      yield* Fiber.join(diarizing);

      expect(opened.count).toBe(2);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          idleThenSilent(opened),
          SpeakerEmbeddingDisabled,
          s3Layer,
          RedisTestLayer,
          Layer.succeed(Persons, {} as never),
          Layer.succeed(Voiceprints, {} as never),
        ),
      ),
    );
  });

  it.live("gives a resubscribed room device fresh voice numbers, also after a restart", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();

      yield* seedCall({ callId, status: "live" });

      const meeting = yield* liveMeeting(callId);

      yield* subscribeRoom(meeting);
      yield* subscribeRoom(meeting);
      yield* subscribeRoom(yield* liveMeeting(callId));

      const voices = yield* db.callParticipant.findMany({
        where: { callId, kind: "voice" },
        select: { identity: true, voiceIndex: true },
        orderBy: { voiceIndex: "asc" },
      });

      expect(voices).toStrictEqual([
        { identity: `voice:${callId}-member:0`, voiceIndex: 0 },
        { identity: `voice:${callId}-member:8`, voiceIndex: 8 },
        { identity: `voice:${callId}-member:16`, voiceIndex: 16 },
      ]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          scriptedSpeakerDiarization({ streams: [heardOneVoice, heardOneVoice, heardOneVoice] }),
          SpeakerEmbeddingDisabled,
          Persons.DefaultWithoutDependencies.pipe(
            Layer.provideMerge(
              Voiceprints.DefaultWithoutDependencies.pipe(Layer.provideMerge(s3Layer)),
            ),
          ),
        ).pipe(Layer.provideMerge(CallTestLayer)),
      ),
    ),
  );

  it.effect("records a linked guest's personal words under their Person", () =>
    Effect.gen(function* () {
      const persons = yield* personalWordsPersons(
        Option.some({ kind: "guest", personId: "person-sam" }),
      );

      expect(persons).toStrictEqual(["person-sam"]);
    }),
  );

  it.effect("records the words of a guest who enrolls no voice under no Person", () =>
    Effect.gen(function* () {
      expect(yield* personalWordsPersons(Option.none())).toStrictEqual([null]);
    }),
  );

  it.effect("records a member's personal words under the member's Person", () =>
    Effect.gen(function* () {
      const persons = yield* personalWordsPersons(
        Option.some({ kind: "member", memberId: BRUNO_MEMBER_ID }),
      );

      expect(persons).toStrictEqual([`person-${BRUNO_MEMBER_ID}`]);
    }),
  );
});
