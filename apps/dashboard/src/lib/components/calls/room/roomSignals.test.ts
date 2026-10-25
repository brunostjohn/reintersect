import { describe, expect, it } from "vitest";
import {
  AGENDA_TOPIC,
  DO_IT_TOPIC,
  decodeAgendaPayload,
  decodeChatPayload,
  decodeChatReactionPayload,
  decodeDoItPayload,
  decodeEchoPayload,
  decodeHeadlinePayload,
  decodeItemPayload,
  decodeListenerPayload,
  decodeListenerVoicesPayload,
  decodeMomentPayload,
  decodeSpeakerPayload,
  decodeTopicsPayload,
  decodeTranscriptSegmentPayload,
  ECHO_TOPIC,
  HEADLINE_TOPIC,
  ITEM_TOPIC,
  LISTENER_TOPIC,
  MOMENT_TOPIC,
  TOPICS_TOPIC,
  TRANSCRIPT_TOPIC,
} from "./roomSignals";

const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

const SEGMENT = {
  id: "seg-1",
  seq: 4,
  participantIdentity: "member:m1",
  name: "Grace Hopper",
  startMs: 12_000,
  endMs: 14_500,
  text: "Let's ship the annual toggle first.",
  final: true,
};

const ECHO = {
  id: "echo-1",
  kind: "decision",
  text: "Annual pricing ships before the beta",
  quote: "We agreed annual goes first.",
  permalink: "/circles/launch/conversations/post-1",
  observedAt: "2026-09-20T10:00:00.000Z",
  sourceLabel: "Pricing sync",
  memberId: null,
  action: null,
  atMs: null,
};

const MOMENT = {
  id: "moment-1",
  kind: "agreement",
  atMs: 612_000,
  seq: 9,
  participantIdentity: "member:m1",
  name: "Grace Hopper",
  text: "So we agree, annual ships first.",
  mentionedMemberId: null,
};

describe("room signal topics", () => {
  it("uses the wire topics", () => {
    expect([
      TRANSCRIPT_TOPIC,
      ECHO_TOPIC,
      LISTENER_TOPIC,
      MOMENT_TOPIC,
      HEADLINE_TOPIC,
      AGENDA_TOPIC,
      DO_IT_TOPIC,
      ITEM_TOPIC,
      TOPICS_TOPIC,
    ]).toEqual([
      "call.transcript.segment",
      "call.echo",
      "call.listener",
      "call.moment",
      "call.headline",
      "call.agenda",
      "call.doit",
      "call.item",
      "call.topics",
    ]);
  });
});

describe("decodeTranscriptSegmentPayload", () => {
  it("decodes a final segment", () => {
    expect(decodeTranscriptSegmentPayload(encode(SEGMENT))).toEqual(SEGMENT);
  });

  it("decodes an interim segment", () => {
    const interim = { ...SEGMENT, seq: -1, final: false, text: "Let's ship" };

    expect(decodeTranscriptSegmentPayload(encode(interim))).toEqual(interim);
  });

  it.each([
    ["missing fields", { id: "seg-1", text: "hi" }],
    ["a fractional start", { ...SEGMENT, startMs: 1.5 }],
    ["a string final flag", { ...SEGMENT, final: "yes" }],
  ])("returns null for %s", (_label, value) => {
    expect(decodeTranscriptSegmentPayload(encode(value))).toBeNull();
  });

  it("returns null for bytes that are not JSON", () => {
    expect(decodeTranscriptSegmentPayload(new TextEncoder().encode("{nope"))).toBeNull();
  });
});

const LEGEND = {
  id: "emoji-1",
  name: "shipit",
  image: "emoji/shipit.png",
  imageTransformedAt: 1000,
  animated: false,
  deleted: false,
};

describe("decodeChatPayload", () => {
  it("keeps the custom emoji legend of a relayed message", () => {
    const decoded = decodeChatPayload(
      encode({
        id: "chat-1",
        participantId: "participant-a",
        kind: "guest",
        memberId: null,
        name: "Priya",
        image: null,
        imageTransformedAt: null,
        body: JSON.stringify({ type: "doc", content: [] }),
        createdAt: "2026-09-20T10:00:00.000Z",
        reactions: [{ emoji: "custom:emoji-1", count: 1, identities: ["guest:participant-a"] }],
        customEmoji: [LEGEND],
      }),
    );

    expect(decoded?.customEmoji).toEqual([LEGEND]);
  });
});

describe("decodeChatReactionPayload", () => {
  it("keeps the legend of a relayed custom reaction", () => {
    const change = {
      messageId: "chat-1",
      identity: "member:m1",
      emoji: "custom:emoji-1",
      action: "added",
      customEmoji: [LEGEND],
    };

    expect(decodeChatReactionPayload(encode(change))).toEqual(change);
  });

  it("returns null when the legend is missing", () => {
    expect(
      decodeChatReactionPayload(
        encode({ messageId: "chat-1", identity: "member:m1", emoji: "👍", action: "added" }),
      ),
    ).toBeNull();
  });
});

describe("decodeEchoPayload", () => {
  it("decodes an echo with its observed time in milliseconds", () => {
    expect(decodeEchoPayload(encode(ECHO))).toEqual({
      ...ECHO,
      observedAt: Date.parse("2026-09-20T10:00:00.000Z"),
    });
  });

  it("keeps nullable citation fields", () => {
    const bare = { ...ECHO, kind: "pastCall", quote: null, permalink: null, sourceLabel: null };

    expect(decodeEchoPayload(encode(bare))).toMatchObject({
      kind: "pastCall",
      quote: null,
      permalink: null,
      sourceLabel: null,
    });
  });

  it.each([
    ["an unknown kind", { ...ECHO, kind: "rumour" }],
    ["an invalid date", { ...ECHO, observedAt: "yesterday" }],
    ["a missing text", { ...ECHO, text: undefined }],
  ])("returns null for %s", (_label, value) => {
    expect(decodeEchoPayload(encode(value))).toBeNull();
  });

  it("keeps a request's timeline position and the do it action", () => {
    const request = { ...ECHO, kind: "request", action: "doIt", atMs: 612_000 };

    expect(decodeEchoPayload(encode(request))).toMatchObject({
      kind: "request",
      action: "doIt",
      atMs: 612_000,
    });
  });

  it("returns null for an echo without its timeline position", () => {
    expect(decodeEchoPayload(encode({ ...ECHO, atMs: undefined }))).toBeNull();
  });

  it("keeps the missing member and the ask to join action", () => {
    const missing = { ...ECHO, kind: "missing", memberId: "m7", action: "askToJoin" };

    expect(decodeEchoPayload(encode(missing))).toMatchObject({
      kind: "missing",
      memberId: "m7",
      action: "askToJoin",
    });
  });
});

describe("decodeMomentPayload", () => {
  it("decodes a moment", () => {
    expect(decodeMomentPayload(encode(MOMENT))).toEqual(MOMENT);
  });

  it.each(["note", "request"])("decodes a %s moment", (kind) => {
    const moment = { ...MOMENT, kind, mentionedMemberId: kind === "note" ? "m2" : null };

    expect(decodeMomentPayload(encode(moment))).toEqual(moment);
  });

  it("keeps the mentioned member of a mention", () => {
    const mention = { ...MOMENT, kind: "mention", mentionedMemberId: "m2" };

    expect(decodeMomentPayload(encode(mention))).toEqual(mention);
  });

  it.each([
    ["an unknown kind", { ...MOMENT, kind: "rumour" }],
    ["a missing text", { ...MOMENT, text: undefined }],
    ["a string time", { ...MOMENT, atMs: "soon" }],
  ])("returns null for %s", (_label, value) => {
    expect(decodeMomentPayload(encode(value))).toBeNull();
  });
});

describe("decodeHeadlinePayload", () => {
  it("decodes a headline", () => {
    const headline = { text: "on the pricing page now", atMs: 660_000 };

    expect(decodeHeadlinePayload(encode(headline))).toEqual(headline);
  });

  it.each([
    ["a missing text", { atMs: 1 }],
    ["a bare string", "on the pricing page now"],
  ])("returns null for %s", (_label, value) => {
    expect(decodeHeadlinePayload(encode(value))).toBeNull();
  });
});

describe("decodeListenerPayload", () => {
  it.each(["listening", "paused", "down"] as const)("decodes %s", (state) => {
    expect(decodeListenerPayload(encode({ state }))).toBe(state);
  });

  it.each([
    ["an unknown state", { state: "asleep" }],
    ["a bare string", "listening"],
    ["an empty object", {}],
  ])("returns null for %s", (_label, value) => {
    expect(decodeListenerPayload(encode(value))).toBeNull();
  });
});

const AGENDA_ITEM = {
  id: "question_call-0_0",
  kind: "question",
  text: "Do we show the per-seat price or the total?",
  sourceLabel: "Last call · Sep 3",
  permalink: "/circles/launch/conversation/post-1/call/call-0/summary?segment=12",
  memberId: null,
  coveredAt: null,
  coveredQuote: null,
  coveredSeq: null,
};

describe("decodeAgendaPayload", () => {
  it("decodes the list with its times in milliseconds", () => {
    const covered = {
      ...AGENDA_ITEM,
      id: "promise_mem-1",
      kind: "promise",
      memberId: "m1",
      coveredAt: "2026-09-20T10:05:00.000Z",
      coveredQuote: "Per seat, totals scare small teams.",
      coveredSeq: 31,
    };

    expect(
      decodeAgendaPayload(
        encode({ builtAt: "2026-09-20T10:00:00.000Z", items: [AGENDA_ITEM, covered] }),
      ),
    ).toEqual({
      builtAt: Date.parse("2026-09-20T10:00:00.000Z"),
      items: [AGENDA_ITEM, { ...covered, coveredAt: Date.parse("2026-09-20T10:05:00.000Z") }],
    });
  });

  it.each([
    ["an unknown kind", { ...AGENDA_ITEM, kind: "rumour" }],
    ["a fractional covered line", { ...AGENDA_ITEM, coveredSeq: 1.5 }],
  ])("returns null for %s", (_label, item) => {
    expect(
      decodeAgendaPayload(encode({ builtAt: "2026-09-20T10:00:00.000Z", items: [item] })),
    ).toBeNull();
  });
});

const DO_IT = {
  echoId: "echo-request",
  memberId: "m1",
  name: "Bruno",
  conversationId: "conversation-1",
  task: "Get the Q2 numbers",
  state: "running",
  summary: null,
  startedAt: "2026-09-20T10:00:00.000Z",
  finishedAt: null,
};

describe("decodeDoItPayload", () => {
  it("decodes a running run", () => {
    expect(decodeDoItPayload(encode(DO_IT))).toEqual({
      ...DO_IT,
      startedAt: Date.parse("2026-09-20T10:00:00.000Z"),
    });
  });

  it("decodes a finished run with its summary", () => {
    const done = {
      ...DO_IT,
      state: "done",
      summary: "Q2 revenue was 412k.",
      finishedAt: "2026-09-20T10:02:00.000Z",
    };

    expect(decodeDoItPayload(encode(done))).toMatchObject({
      state: "done",
      summary: "Q2 revenue was 412k.",
      finishedAt: Date.parse("2026-09-20T10:02:00.000Z"),
    });
  });

  it("returns null for an unknown state", () => {
    expect(decodeDoItPayload(encode({ ...DO_IT, state: "queued" }))).toBeNull();
  });
});

const ITEM = {
  id: "call-1_note_42",
  kind: "note",
  status: "open",
  text: "Austin should check out the calls feature",
  quote: "we should leave a note for Austin because he should check out the calls feature",
  seq: 42,
  atMs: 612_000,
  speakerIdentity: "member:m1",
  speakerName: "Bruno St John",
  ownerParticipantId: null,
  ownerIdentity: null,
  ownerName: null,
  ownerMemberId: null,
  addresseeMemberId: "member-austin",
  addresseeName: "Austin Reed",
  reachesAt: "2026-10-01T07:00:00.000Z",
  createdAt: "2026-09-30T14:10:00.000Z",
};

describe("decodeItemPayload", () => {
  it("decodes an item with its times in milliseconds", () => {
    expect(decodeItemPayload(encode(ITEM))).toEqual({
      ...ITEM,
      reachesAt: Date.parse("2026-10-01T07:00:00.000Z"),
      createdAt: Date.parse("2026-09-30T14:10:00.000Z"),
    });
  });

  it("keeps an owned action without a delivery time", () => {
    const action = {
      ...ITEM,
      id: "call-1_action_50",
      kind: "action",
      ownerParticipantId: "participant-fabia",
      ownerIdentity: "member:m2",
      ownerName: "Fabia",
      ownerMemberId: "m2",
      addresseeMemberId: null,
      addresseeName: null,
      reachesAt: null,
    };

    expect(decodeItemPayload(encode(action))).toMatchObject({
      kind: "action",
      ownerIdentity: "member:m2",
      ownerMemberId: "m2",
      reachesAt: null,
    });
  });

  it.each([
    ["an unknown kind", { ...ITEM, kind: "promise" }],
    ["an unknown status", { ...ITEM, status: "done" }],
    ["a fractional line", { ...ITEM, seq: 4.5 }],
    ["an invalid date", { ...ITEM, createdAt: "today" }],
  ])("returns null for %s", (_label, value) => {
    expect(decodeItemPayload(encode(value))).toBeNull();
  });
});

describe("decodeTopicsPayload", () => {
  it("keeps the revision and the topics without the wire time", () => {
    expect(
      decodeTopicsPayload(
        encode({ revision: 3, topics: ["R&D grant sign-off", "calls feature"], atMs: 660_000 }),
      ),
    ).toEqual({ revision: 3, topics: ["R&D grant sign-off", "calls feature"] });
  });

  it.each([
    ["a fractional revision", { revision: 1.5, topics: [], atMs: 1 }],
    ["a bare list", ["R&D grant sign-off"]],
  ])("returns null for %s", (_label, value) => {
    expect(decodeTopicsPayload(encode(value))).toBeNull();
  });
});

describe("decodeSpeakerPayload", () => {
  const speaker = {
    deviceIdentity: "member:room",
    voiceIdentity: "voice:device-1:2",
    index: 2,
    personId: null,
    memberId: null,
    name: null,
    resolution: "pending",
    confidence: 0.54,
    suggestion: { personId: "person-sam", name: "Sam Lee" },
  };

  it("decodes a call.speaker message", () => {
    expect(decodeSpeakerPayload(encode(speaker))).toEqual(speaker);
  });

  it("rejects an unknown resolution", () => {
    expect(decodeSpeakerPayload(encode({ ...speaker, resolution: "maybe" }))).toBeNull();
  });
});

describe("decodeListenerVoicesPayload", () => {
  it("reads the track modes when the listener sends them", () => {
    const voices = [{ deviceIdentity: "member:room", mode: "multi" }];

    expect(decodeListenerVoicesPayload(encode({ state: "listening", voices }))).toEqual(voices);
    expect(decodeListenerVoicesPayload(encode({ state: "listening", voices: [] }))).toEqual([]);
  });

  it("returns null when an older listener leaves them out", () => {
    expect(decodeListenerVoicesPayload(encode({ state: "listening" }))).toBeNull();
  });
});
