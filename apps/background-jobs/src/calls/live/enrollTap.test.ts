import type {
  EmbeddingResult,
  InsertVoiceprintOptions,
  LoadCandidatesOptions,
} from "@reintersect/effect/services";
import type { VoiceCandidate } from "@reintersect/voice";
import type { EnrollState, EnrollWindow } from "#calls/live/enrollTap";
import type { LiveSegmentDraft } from "#calls/live/types";
import type { MeetingVoices, VoiceOwner } from "#calls/live/voiceTypes";
import { describe, expect, it } from "@effect/vitest";
import { Persons, VOICE_EMBEDDING_DIMS, Voiceprints } from "@reintersect/effect/services";
import { scriptedSpeakerEmbedding } from "@reintersect/effect/test/voice";
import { EMBEDDING_DIMS } from "@reintersect/voice";
import { Array, Effect, Exit, HashMap, Layer, Option, Stream } from "effect";
import {
  advanceEnroll,
  enrollWindowOf,
  INITIAL_ENROLL_STATE,
  makeEnrollTap,
  spokenMs,
  windowPurity,
} from "#calls/live/enrollTap";

const unit = (axis: number) => Array.makeBy(EMBEDDING_DIMS, (index) => (index === axis ? 1 : 0));

const window = (axis: number, ownerScore: Option.Option<number>): EnrollWindow => ({
  startMs: 0,
  endMs: 3000,
  embedding: unit(axis),
  pcm: new Int16Array(0),
  ownerScore,
});

interface FeedOptions {
  readonly windows: ReadonlyArray<EnrollWindow>;
  readonly ownerKnown: boolean;
  readonly state?: EnrollState;
}

const feed = ({ windows, ownerKnown, state = INITIAL_ENROLL_STATE }: FeedOptions) =>
  Array.reduce(windows, { state, actions: Array.empty<string>() }, (current, next) => {
    const advanced = advanceEnroll({ state: current.state, window: next, ownerKnown });

    return { state: advanced.state, actions: [...current.actions, advanced.action.kind] };
  });

const words = (spans: ReadonlyArray<readonly [number, number]>) =>
  Array.map(spans, ([startMs, endMs]) => ({ startMs, endMs, text: "word", confidence: 0.9 }));

const GUEST_IDENTITY = "guest:participant-sam";

const embedded = (axis: number): Exit.Exit<EmbeddingResult> =>
  Exit.succeed({
    model: "wespeaker-resnet34-lm",
    modelVersion: "f0c48c2",
    dims: VOICE_EMBEDDING_DIMS,
    embedding: unit(axis),
    speechMs: 3000,
  });

const spoken = (id: string): LiveSegmentDraft => ({
  trackSid: "TR_sam",
  participantId: "participant-sam",
  participantIdentity: GUEST_IDENTITY,
  name: "Sam Lee",
  id,
  startMs: 0,
  endMs: 5200,
  text: "Shipping Friday",
  confidence: 0.9,
  wordCount: 2,
  final: true,
  words: [
    { startMs: 0, endMs: 3000, text: "Shipping", confidence: 0.9 },
    { startMs: 3100, endMs: 5200, text: "Friday", confidence: 0.9 },
  ],
});

interface TapRecord {
  readonly resolved: string[];
  readonly loaded: LoadCandidatesOptions[];
  readonly enrolled: InsertVoiceprintOptions[];
  readonly secondVoices: string[];
}

const emptyRecord = (): TapRecord => ({ resolved: [], loaded: [], enrolled: [], secondVoices: [] });

const tapMeeting = (record: TapRecord) =>
  ({
    enabled: true,
    evalCapture: false,
    organizationId: "org-1",
    callId: "call-1",
    timelineOriginMs: 0,
    modes: {
      register: () => Effect.void,
      secondVoice: (deviceIdentity) =>
        Effect.sync(() => void record.secondVoices.push(deviceIdentity)),
      leave: () => Effect.void,
      isMulti: () => Effect.succeed(false),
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
  }) satisfies MeetingVoices;

interface TapLayerOptions {
  readonly record: TapRecord;
  readonly candidates: ReadonlyArray<VoiceCandidate>;
  readonly embeddings: ReadonlyArray<Exit.Exit<EmbeddingResult>>;
}

const tapLayer = ({ record, candidates, embeddings }: TapLayerOptions) =>
  Layer.mergeAll(
    scriptedSpeakerEmbedding({ embeddings }),
    Layer.succeed(Persons, {
      ensureMemberPerson: (memberId: string) =>
        Effect.sync(() => {
          record.resolved.push(`member:${memberId}`);

          return { id: `person-${memberId}` };
        }),
      resolve: (personId: string) =>
        Effect.sync(() => {
          record.resolved.push(`person:${personId}`);

          return { id: personId };
        }),
    } as never),
    Layer.succeed(Voiceprints, {
      loadCandidates: (options: LoadCandidatesOptions) =>
        Effect.sync(() => {
          record.loaded.push(options);

          return candidates;
        }),
      putClip: () => Effect.succeed("voice/clips/org-1/clip.wav"),
      enroll: (options: InsertVoiceprintOptions) =>
        Effect.sync(() => void record.enrolled.push(options)),
    } as never),
  );

const SAM: VoiceOwner = { kind: "guest", personId: "person-sam" };

interface HearOptions {
  readonly record: TapRecord;
  readonly owner: VoiceOwner;
  readonly finals: number;
}

const hear = ({ record, owner, finals }: HearOptions) =>
  Effect.gen(function* () {
    const tap = yield* makeEnrollTap({
      meeting: tapMeeting(record),
      deviceIdentity: GUEST_IDENTITY,
      owner,
    });

    yield* tap.pcm({ atMs: 0, wallMs: 0, pcm: new Int16Array(6000 * 16) });
    yield* Effect.forEach(Array.range(1, finals), (index) => tap.heard(spoken(`final-${index}`)), {
      discard: true,
    });
  });

describe("personal track enrollment", () => {
  it("enrolls three pure windows of a speaker who has no voiceprints yet", () => {
    const fed = feed({
      windows: [window(0, Option.none()), window(0, Option.none()), window(0, Option.none())],
      ownerKnown: false,
    });

    expect(fed.actions).toStrictEqual(["none", "none", "enroll"]);
    expect(fed.state).toMatchObject({ enrolled: 1, windows: [], lowStreak: 0 });
  });

  it("enrolls only windows that match a known owner at accept plus margin", () => {
    const matching = feed({
      windows: [
        window(0, Option.some(0.7)),
        window(0, Option.some(0.66)),
        window(0, Option.some(0.8)),
      ],
      ownerKnown: true,
    });
    const borderline = feed({
      windows: [
        window(0, Option.some(0.7)),
        window(0, Option.some(0.63)),
        window(0, Option.some(0.8)),
      ],
      ownerKnown: true,
    });

    expect(matching.actions).toStrictEqual(["none", "none", "enroll"]);
    expect(borderline.actions).toStrictEqual(["none", "none", "none"]);
  });

  it("does not enroll windows that sound like different people", () => {
    const fed = feed({
      windows: [window(0, Option.none()), window(1, Option.none()), window(0, Option.none())],
      ownerKnown: false,
    });

    expect(fed.actions).toStrictEqual(["none", "none", "none"]);
  });

  it("stops after three voiceprints in one meeting", () => {
    const pure = Array.makeBy(3, () => window(0, Option.none()));
    const fed = feed({
      windows: pure,
      ownerKnown: false,
      state: { ...INITIAL_ENROLL_STATE, enrolled: 3 },
    });

    expect(fed.actions).toStrictEqual(["none", "none", "none"]);
  });

  it("flips the track to the room after two windows below suggest against the owner", () => {
    const fed = feed({
      windows: [window(3, Option.some(0.31)), window(4, Option.some(0.28))],
      ownerKnown: true,
    });

    expect(fed.actions).toStrictEqual(["none", "secondVoice"]);
    expect(fed.state.stopped).toBe(true);
  });

  it("never reads a second voice off a speaker without voiceprints", () => {
    const fed = feed({
      windows: [window(3, Option.none()), window(4, Option.none())],
      ownerKnown: false,
    });

    expect(fed.actions).toStrictEqual(["none", "none"]);
  });

  it("picks a two to four second window from a final's words", () => {
    expect(
      enrollWindowOf(
        words([
          [1000, 1400],
          [1500, 2600],
        ]),
      ),
    ).toStrictEqual(Option.none());
    expect(
      enrollWindowOf(
        words([
          [1000, 2000],
          [2100, 3500],
        ]),
      ),
    ).toStrictEqual(Option.some({ startMs: 1000, endMs: 3500 }));
    expect(
      enrollWindowOf(
        words([
          [1000, 2000],
          [6000, 9000],
        ]),
      ),
    ).toStrictEqual(Option.some({ startMs: 1000, endMs: 5000 }));
  });

  it("counts speech by word timings and scores purity by the closest pair", () => {
    expect(
      spokenMs(
        words([
          [0, 400],
          [500, 1500],
        ]),
      ),
    ).toBe(1400);
    expect(windowPurity([window(0, Option.none()), window(0, Option.none())])).toBe(1);
    expect(windowPurity([window(0, Option.none()), window(1, Option.none())])).toBe(0);
  });
});

describe("personal track tap", () => {
  it.effect("enrolls a linked guest's own track into their Person", () => {
    const record = emptyRecord();

    return hear({ record, owner: SAM, finals: 3 }).pipe(
      Effect.zipRight(
        Effect.sync(() => {
          expect(record.resolved).toStrictEqual(["person:person-sam"]);
          expect(Array.map(record.loaded, ({ personIds }) => personIds)).toStrictEqual([
            ["person-sam"],
          ]);
          expect(
            Array.map(record.enrolled, ({ personId, channel, source, callId }) => ({
              personId,
              channel,
              source,
              callId,
            })),
          ).toStrictEqual([
            { personId: "person-sam", channel: "personal", source: "meeting", callId: "call-1" },
          ]);
          expect(record.secondVoices).toStrictEqual([]);
        }),
      ),
      Effect.provide(
        tapLayer({
          record,
          candidates: [],
          embeddings: [embedded(0), embedded(0), embedded(0), embedded(0)],
        }),
      ),
    );
  });

  it.effect(
    "flips a linked guest's track to the room on a second voice over their voiceprints",
    () => {
      const record = emptyRecord();
      const known: VoiceCandidate = {
        personId: "person-sam",
        samples: [
          {
            id: "voiceprint-sam",
            embedding: unit(0),
            channel: "personal",
            source: "meeting",
            createdAtMs: 0,
            speechMs: 3000,
          },
        ],
      };

      return hear({ record, owner: SAM, finals: 2 }).pipe(
        Effect.zipRight(
          Effect.sync(() => {
            expect(record.secondVoices).toStrictEqual([GUEST_IDENTITY]);
            expect(record.enrolled).toStrictEqual([]);
          }),
        ),
        Effect.provide(
          tapLayer({ record, candidates: [known], embeddings: [embedded(3), embedded(4)] }),
        ),
      );
    },
  );

  it.effect("still enrolls a member's own track into the member's Person", () => {
    const record = emptyRecord();

    return hear({ record, owner: { kind: "member", memberId: "bruno" }, finals: 3 }).pipe(
      Effect.zipRight(
        Effect.sync(() => {
          expect(record.resolved).toStrictEqual(["member:bruno"]);
          expect(
            Array.map(record.enrolled, ({ personId, channel }) => ({ personId, channel })),
          ).toStrictEqual([{ personId: "person-bruno", channel: "personal" }]);
        }),
      ),
      Effect.provide(
        tapLayer({
          record,
          candidates: [],
          embeddings: [embedded(0), embedded(0), embedded(0), embedded(0)],
        }),
      ),
    );
  });
});
