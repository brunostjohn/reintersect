import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import {
  CALL_AGENDA_TOPIC,
  CALL_AWAY_UNTIL_ATTRIBUTE,
  CALL_DO_IT_TOPIC,
  CALL_ECHO_TOPIC,
  CALL_HEADLINE_TOPIC,
  CALL_LISTENER_TOPIC,
  CALL_MOMENT_TOPIC,
  CALL_ROOM_ATTRIBUTE,
  CALL_SPEAKER_TOPIC,
  CALL_TRANSCRIPT_SEGMENT_TOPIC,
  CallAgendaWire,
  CallDoItWire,
  CallEchoWire,
  CallHeadlineWire,
  CallListenerWire,
  CallLiveSchema,
  CallMomentWire,
  CallSpeakerWire,
  CallTranscriptSegmentWire,
} from "./callLive";

const SEGMENT = {
  id: "segment-1",
  seq: 4,
  participantIdentity: "member:member-1",
  name: "Fabia",
  startMs: 12_400,
  endMs: 15_100,
  text: "Let's ship it on Friday.",
  final: true,
};

const ECHO_ENCODED = {
  id: "memory-1",
  kind: "decision",
  text: "Ship the calls beta on Friday.",
  quote: "We'll ship it Friday.",
  permalink: "https://app.reintersect.test/circles/core/conversation/post-1#call-1",
  observedAt: "2026-09-03T10:15:00.000Z",
  sourceLabel: "Sep 3 call",
  memberId: null,
  action: null,
  atMs: null,
} as const;

const MOMENT = {
  id: "segment-4_mention",
  kind: "mention",
  atMs: 64_000,
  seq: 4,
  participantIdentity: "member:member-1",
  name: "Fabia",
  text: "Nadia would know how billing works.",
  mentionedMemberId: "member-2",
} as const;

const HEADLINE = { text: "on the pricing page now", atMs: 60_000 } as const;

const AGENDA_ITEM = {
  id: "question_call-0_0",
  kind: "question",
  text: "Who owns the pricing page copy?",
  sourceLabel: "Last call · Sep 3",
  permalink: "https://app.reintersect.test/circles/core/conversation/post-1/call/call-0/summary",
  memberId: null,
  coveredAt: null,
  coveredQuote: null,
  coveredSeq: null,
} as const;

const AGENDA = { builtAt: "2026-09-27T09:00:00.000Z", items: [AGENDA_ITEM] } as const;

const ITEM = {
  id: "call-1_note_12",
  kind: "note",
  status: "open",
  text: "Tell Nadia the billing copy is ready for review.",
  quote: "Let Nadia know the billing copy is ready.",
  seq: 12,
  atMs: 96_000,
  speakerIdentity: "member:member-1",
  speakerName: "Fabia",
  ownerParticipantId: null,
  ownerIdentity: null,
  ownerName: null,
  ownerMemberId: null,
  addresseeMemberId: "member-2",
  addresseeName: "Nadia",
  reachesAt: "2026-09-28T09:00:00.000Z",
  createdAt: "2026-09-27T09:06:00.000Z",
} as const;

const TOPICS = {
  revision: 3,
  topics: ["Pricing page copy", "Billing beta"],
  atMs: 120_000,
} as const;

const DO_IT = {
  echoId: "request-7",
  memberId: "member-1",
  name: "Bruno",
  conversationId: "conversation-1",
  task: "Get the Q2 numbers",
  state: "running",
  summary: null,
  startedAt: "2026-09-27T09:05:00.000Z",
  finishedAt: null,
} as const;

describe("call live topics", () => {
  it("names each room data channel topic", () => {
    expect([
      CALL_TRANSCRIPT_SEGMENT_TOPIC,
      CALL_ECHO_TOPIC,
      CALL_LISTENER_TOPIC,
      CALL_MOMENT_TOPIC,
      CALL_HEADLINE_TOPIC,
      CALL_AGENDA_TOPIC,
      CALL_DO_IT_TOPIC,
    ]).toStrictEqual([
      "call.transcript.segment",
      "call.echo",
      "call.listener",
      "call.moment",
      "call.headline",
      "call.agenda",
      "call.doit",
    ]);
  });

  it("names the away participant attribute", () => {
    expect(CALL_AWAY_UNTIL_ATTRIBUTE).toBe("away_until");
  });
});

describe("CallTranscriptSegmentWire", () => {
  it("round trips a final segment", () => {
    const decoded = Schema.decodeUnknownSync(CallTranscriptSegmentWire)(SEGMENT);

    expect(Schema.encodeSync(CallTranscriptSegmentWire)(decoded)).toStrictEqual(SEGMENT);
  });

  it("carries an interim with the provisional sequence", () => {
    const interim = { ...SEGMENT, seq: -1, final: false };

    expect(Schema.decodeUnknownSync(CallTranscriptSegmentWire)(interim)).toStrictEqual(interim);
  });

  it("rejects fractional offsets", () => {
    expect(() =>
      Schema.decodeUnknownSync(CallTranscriptSegmentWire)({ ...SEGMENT, startMs: 12.5 }),
    ).toThrow();
  });
});

describe("CallEchoWire", () => {
  it("decodes the observed date and encodes it back to an ISO string", () => {
    const decoded = Schema.decodeUnknownSync(CallEchoWire)(ECHO_ENCODED);

    expect(decoded.observedAt).toStrictEqual(new Date("2026-09-03T10:15:00.000Z"));
    expect(Schema.encodeSync(CallEchoWire)(decoded)).toStrictEqual(ECHO_ENCODED);
  });

  it("keeps a missing quote, link and label as null", () => {
    const bare = { ...ECHO_ENCODED, kind: "kept", quote: null, permalink: null, sourceLabel: null };

    const decoded = Schema.decodeUnknownSync(CallEchoWire)(bare);

    expect(Schema.encodeSync(CallEchoWire)(decoded)).toStrictEqual(bare);
  });

  it("rejects a kind outside the closed set", () => {
    expect(() =>
      Schema.decodeUnknownSync(CallEchoWire)({ ...ECHO_ENCODED, kind: "contradiction" }),
    ).toThrow();
  });

  it("carries the missing member and the ask to join action", () => {
    const missing = {
      ...ECHO_ENCODED,
      kind: "missing",
      quote: null,
      permalink: null,
      sourceLabel: null,
      memberId: "member-2",
      action: "askToJoin",
    };

    const decoded = Schema.decodeUnknownSync(CallEchoWire)(missing);

    expect(Schema.encodeSync(CallEchoWire)(decoded)).toStrictEqual(missing);
  });

  it("reads a guest echo and rejects an unknown action", () => {
    const guest = { ...ECHO_ENCODED, kind: "guest" };

    expect(Schema.decodeUnknownSync(CallEchoWire)(guest).kind).toBe("guest");
    expect(() =>
      Schema.decodeUnknownSync(CallEchoWire)({ ...ECHO_ENCODED, action: "call" }),
    ).toThrow();
  });
});

describe("CallEchoWire request", () => {
  it("carries the request's call time and the do it action", () => {
    const request = {
      ...ECHO_ENCODED,
      kind: "request",
      text: "Get the Q2 numbers",
      quote: "Can we get the Q2 numbers before we decide?",
      sourceLabel: "Grace asked",
      action: "doIt",
      atMs: 184_000,
    };

    const decoded = Schema.decodeUnknownSync(CallEchoWire)(request);

    expect(Schema.encodeSync(CallEchoWire)(decoded)).toStrictEqual(request);
  });

  it("requires the call time field", () => {
    const { atMs: _atMs, ...withoutAtMs } = ECHO_ENCODED;

    expect(() => Schema.decodeUnknownSync(CallEchoWire)(withoutAtMs)).toThrow();
  });
});

describe("CallMomentWire", () => {
  it("round trips a mention of a circle member", () => {
    const decoded = Schema.decodeUnknownSync(CallMomentWire)(MOMENT);

    expect(Schema.encodeSync(CallMomentWire)(decoded)).toStrictEqual(MOMENT);
  });

  it("keeps agreements and promises without a mentioned member", () => {
    const kinds = ["agreement", "promise"].map(
      (kind) =>
        Schema.decodeUnknownSync(CallMomentWire)({ ...MOMENT, kind, mentionedMemberId: null }).kind,
    );

    expect(kinds).toStrictEqual(["agreement", "promise"]);
  });

  it("rejects a kind outside the closed set", () => {
    expect(() => Schema.decodeUnknownSync(CallMomentWire)({ ...MOMENT, kind: "joke" })).toThrow();
  });

  it("carries a note's addressee and an unaddressed request", () => {
    const note = Schema.decodeUnknownSync(CallMomentWire)({ ...MOMENT, kind: "note" });
    const request = Schema.decodeUnknownSync(CallMomentWire)({
      ...MOMENT,
      kind: "request",
      mentionedMemberId: null,
    });

    expect([note.kind, note.mentionedMemberId, request.kind]).toStrictEqual([
      "note",
      "member-2",
      "request",
    ]);
  });
});

describe("CallHeadlineWire", () => {
  it("round trips the minute's line", () => {
    expect(
      Schema.encodeSync(CallHeadlineWire)(Schema.decodeUnknownSync(CallHeadlineWire)(HEADLINE)),
    ).toStrictEqual(HEADLINE);
  });
});

describe("CallListenerWire", () => {
  it("round trips each listener state", () => {
    const states = ["listening", "paused", "down"].map((state) =>
      Schema.encodeSync(CallListenerWire)(Schema.decodeUnknownSync(CallListenerWire)({ state })),
    );

    expect(states).toStrictEqual([{ state: "listening" }, { state: "paused" }, { state: "down" }]);
  });

  it("rejects an unknown state", () => {
    expect(() => Schema.decodeUnknownSync(CallListenerWire)({ state: "recording" })).toThrow();
  });
});

describe("CallAgendaWire", () => {
  it("round trips an open item", () => {
    const decoded = Schema.decodeUnknownSync(CallAgendaWire)(AGENDA);

    expect(decoded.builtAt).toStrictEqual(new Date("2026-09-27T09:00:00.000Z"));
    expect(Schema.encodeSync(CallAgendaWire)(decoded)).toStrictEqual(AGENDA);
  });

  it("round trips a covered promise with its grounding", () => {
    const covered = {
      builtAt: AGENDA.builtAt,
      items: [
        {
          ...AGENDA_ITEM,
          id: "promise_memory-3",
          kind: "promise",
          sourceLabel: "Grace promised",
          memberId: "member-3",
          coveredAt: "2026-09-27T09:12:00.000Z",
          coveredQuote: "I sent the tiers over this morning.",
          coveredSeq: 41,
        },
      ],
    };

    const decoded = Schema.decodeUnknownSync(CallAgendaWire)(covered);

    expect(decoded.items[0]?.coveredAt).toBeInstanceOf(Date);
    expect(Schema.encodeSync(CallAgendaWire)(decoded)).toStrictEqual(covered);
  });

  it("rejects an unknown item kind and a fractional covered sequence", () => {
    const decode = Schema.decodeUnknownSync(CallAgendaWire);

    expect(() => decode({ ...AGENDA, items: [{ ...AGENDA_ITEM, kind: "topic" }] })).toThrow();
    expect(() => decode({ ...AGENDA, items: [{ ...AGENDA_ITEM, coveredSeq: 4.5 }] })).toThrow();
  });
});

describe("CallDoItWire", () => {
  it("round trips a running run", () => {
    const decoded = Schema.decodeUnknownSync(CallDoItWire)(DO_IT);

    expect(decoded.startedAt).toBeInstanceOf(Date);
    expect(Schema.encodeSync(CallDoItWire)(decoded)).toStrictEqual(DO_IT);
  });

  it("round trips a finished run with its summary", () => {
    const done = {
      ...DO_IT,
      state: "done",
      summary: "Q2 revenue closed at 1.2M.",
      finishedAt: "2026-09-27T09:07:00.000Z",
    };

    expect(
      Schema.encodeSync(CallDoItWire)(Schema.decodeUnknownSync(CallDoItWire)(done)),
    ).toStrictEqual(done);
  });

  it("rejects an unknown state", () => {
    expect(() => Schema.decodeUnknownSync(CallDoItWire)({ ...DO_IT, state: "queued" })).toThrow();
  });
});

describe("CallLiveSchema", () => {
  it("round trips the late join snapshot", () => {
    const encoded = {
      listener: "listening",
      offRecordSince: 1_790_000_000_000,
      echoes: [ECHO_ENCODED],
      headline: HEADLINE,
      moments: [MOMENT],
      agenda: AGENDA,
      doIts: [DO_IT],
      items: [ITEM],
      topics: TOPICS,
    };

    const decoded = Schema.decodeUnknownSync(CallLiveSchema)(encoded);

    expect(decoded.echoes[0]?.observedAt).toBeInstanceOf(Date);
    expect(decoded.agenda?.builtAt).toBeInstanceOf(Date);
    expect(decoded.doIts[0]?.startedAt).toBeInstanceOf(Date);
    expect(decoded.items[0]?.reachesAt).toBeInstanceOf(Date);
    expect(decoded.items[0]?.createdAt).toBeInstanceOf(Date);
    expect(Schema.encodeSync(CallLiveSchema)(decoded)).toStrictEqual(encoded);
  });

  it("reads a silent room", () => {
    const silent = {
      listener: "down",
      offRecordSince: null,
      echoes: [],
      headline: null,
      moments: [],
      agenda: null,
      doIts: [],
      items: [],
      topics: null,
    };

    expect(Schema.decodeUnknownSync(CallLiveSchema)(silent)).toStrictEqual(silent);
  });
});

describe("room voices on the wire", () => {
  const SPEAKER = {
    deviceIdentity: "member:member-room",
    voiceIdentity: "voice:participant-room:1",
    index: 1,
    personId: null,
    memberId: null,
    name: null,
    resolution: "pending",
    confidence: 0.55,
    suggestion: { personId: "person-sam", name: "Sam" },
  } as const;

  it("names the speaker topic and the room device attribute", () => {
    expect([CALL_SPEAKER_TOPIC, CALL_ROOM_ATTRIBUTE]).toStrictEqual([
      "call.speaker",
      "reintersect.room",
    ]);
  });

  it("round trips a voice that might be someone", () => {
    const decoded = Schema.decodeUnknownSync(CallSpeakerWire)(SPEAKER);

    expect(Schema.encodeSync(CallSpeakerWire)(decoded)).toStrictEqual(SPEAKER);
    expect(() =>
      Schema.decodeUnknownSync(CallSpeakerWire)({ ...SPEAKER, resolution: "guessed" }),
    ).toThrow();
  });

  it("carries each track's mode in the listener state and still reads the old shape", () => {
    const voices = [{ deviceIdentity: "member:member-room", mode: "multi" }] as const;

    expect(
      Schema.decodeUnknownSync(CallListenerWire)({ state: "listening", voices }),
    ).toStrictEqual({ state: "listening", voices });
    expect(Schema.decodeUnknownSync(CallListenerWire)({ state: "down" })).toStrictEqual({
      state: "down",
    });
    expect(() =>
      Schema.decodeUnknownSync(CallListenerWire)({
        state: "listening",
        voices: [{ deviceIdentity: "member:member-room", mode: "stereo" }],
      }),
    ).toThrow();
  });
});
