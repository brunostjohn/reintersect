import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { readableCallChat } from "#calls/chatText";
import {
  BROKEN_CHAT_BODY,
  chatBody,
  MENTION_LINK_CHAT_BODY,
  MENTION_LINK_CHAT_TEXT,
} from "#calls/chatTextFixtures";
import { buildCallChatDocuments, buildCallTurnDocuments } from "./callTranscriptDocuments";
import { CALL_ORIGIN_MS, CALL_ROW, CALL_SEGMENTS, callEpochMs } from "./callTranscriptFixtures";

const CALL_FIELDS = {
  orgId: "org-1",
  circleIds: ["circle-1"],
  callId: "call-1",
  postId: "post-1",
  teamSlug: "launch",
  title: "Launch plan",
  summaryKind: null,
};

const TURN_FIELDS = { ...CALL_FIELDS, kind: "turn", messageId: null };

const words = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => `w${from + index}`).join(" ");

const longSegment = (seq: number, startMs: number, text: string) => ({
  id: `segment-${seq}`,
  seq,
  participantId: "participant-ada",
  startMs,
  endMs: startMs + 19_500,
  text,
});

const LONG_SEGMENTS = [
  longSegment(0, 0, words(0, 60)),
  longSegment(1, 20_000, words(60, 60)),
  longSegment(2, 40_000, words(120, 150)),
];

describe("buildCallTurnDocuments", () => {
  it("indexes one document per spoken turn under its speaker, in the call's circle", () => {
    expect(
      buildCallTurnDocuments({ call: CALL_ROW, segments: CALL_SEGMENTS, title: "Launch plan" }),
    ).toStrictEqual([
      {
        ...TURN_FIELDS,
        id: "callturn_call-1_0",
        text: "We ship Friday. After the review.",
        createdAt: callEpochMs(0),
        speakerName: "Ada Lovelace",
        speakerProbable: false,
        speakerMemberId: "member-1",
        segmentSeq: 0,
        startMs: 0,
      },
      {
        ...TURN_FIELDS,
        id: "callturn_call-1_2",
        text: "Works for me.",
        createdAt: callEpochMs(5000),
        speakerName: "Sam",
        speakerProbable: false,
        speakerMemberId: null,
        segmentSeq: 2,
        startMs: 5000,
      },
      {
        ...TURN_FIELDS,
        id: "callturn_call-1_3",
        text: "Noted the launch date.",
        createdAt: callEpochMs(7000),
        speakerName: null,
        speakerProbable: false,
        speakerMemberId: null,
        segmentSeq: 3,
        startMs: 7000,
      },
    ]);
  });

  it("names a guest with no stored name as a guest", () => {
    const [, guestTurn] = buildCallTurnDocuments({
      call: {
        ...CALL_ROW,
        participants: CALL_ROW.participants.map((participant) =>
          participant.kind === "guest" ? { ...participant, guestName: null } : participant,
        ),
      },
      segments: CALL_SEGMENTS,
      title: "Launch plan",
    });

    expect(guestTurn?.speakerName).toBe("Guest");
  });

  it("names a person who joined from a connected workspace with their workspace", () => {
    const call = {
      ...CALL_ROW,
      participants: CALL_ROW.participants.map((participant) =>
        participant.kind === "guest"
          ? {
              ...participant,
              kind: "external" as const,
              actor: { externalWorkspaceName: "Rocicorp" },
            }
          : participant,
      ),
    };
    const [, externalTurn] = buildCallTurnDocuments({
      call,
      segments: CALL_SEGMENTS,
      title: "Launch plan",
    });

    expect(externalTurn).toMatchObject({ speakerName: "Sam · Rocicorp", speakerMemberId: null });
  });

  it("falls back to the start time when the timeline origin is missing", () => {
    const [first] = buildCallTurnDocuments({
      call: { ...CALL_ROW, timelineOriginMs: null },
      segments: CALL_SEGMENTS,
      title: "Launch plan",
    });

    expect(first?.createdAt).toBe(callEpochMs(0));
  });

  it("windows a long turn into overlapping chunks that each start at their first segment", () => {
    const documents = buildCallTurnDocuments({
      call: CALL_ROW,
      segments: LONG_SEGMENTS,
      title: "Launch plan",
    });

    expect(
      documents.map(({ id, segmentSeq, startMs, createdAt }) => ({
        id,
        segmentSeq,
        startMs,
        createdAt,
      })),
    ).toStrictEqual([
      { id: "callturn_call-1_0", segmentSeq: 0, startMs: 0, createdAt: callEpochMs(0) },
      {
        id: "callturn_call-1_1",
        segmentSeq: 1,
        startMs: 20_000,
        createdAt: callEpochMs(20_000),
      },
      {
        id: "callturn_call-1_2",
        segmentSeq: 2,
        startMs: 40_000,
        createdAt: callEpochMs(40_000),
      },
      {
        id: "callturn_call-1_2_p1",
        segmentSeq: 2,
        startMs: 40_000,
        createdAt: callEpochMs(40_000),
      },
    ]);
    expect(documents[1]?.text.startsWith(words(48, 12))).toBe(true);
    expect(documents[1]?.text.endsWith(words(60, 60))).toBe(true);
  });

  it("keeps a guessed room voice's plain name, flags it probable and numbers the unnamed", () => {
    const voice = (
      voiceIndex: number,
      voiceResolution: "auto" | "labeled" | "unknown",
      person: { readonly name: string; readonly memberId: string | null } | null,
    ) => ({
      id: `voice-${voiceIndex}`,
      kind: "voice" as const,
      memberId: null,
      personId: person === null ? null : `person-${voiceIndex}`,
      deviceParticipantId: "participant-ada",
      voiceIndex,
      voiceResolution,
      guestName: null,
      firstJoinedAt: null,
      createdAt: new Date(CALL_ORIGIN_MS),
      member: null,
      actor: null,
      person,
    });
    const segment = (seq: number, participantId: string) => ({
      id: `voice-segment-${seq}`,
      seq,
      participantId,
      startMs: seq * 10_000,
      endMs: seq * 10_000 + 2000,
      text: `Line ${seq}.`,
    });

    const documents = buildCallTurnDocuments({
      call: {
        ...CALL_ROW,
        participants: [
          ...CALL_ROW.participants,
          voice(2, "auto", { name: "Priya Shah", memberId: null }),
          voice(5, "labeled", { name: "Sam Okoro", memberId: null }),
          voice(7, "unknown", null),
        ],
      },
      segments: [segment(1, "voice-2"), segment(2, "voice-5"), segment(3, "voice-7")],
      title: "Launch plan",
    });

    expect(
      documents.map(({ speakerName, speakerProbable }) => ({ speakerName, speakerProbable })),
    ).toEqual([
      { speakerName: "Priya Shah", speakerProbable: true },
      { speakerName: "Sam Okoro", speakerProbable: false },
      { speakerName: "Voice 3", speakerProbable: false },
    ]);
  });
});

describe("buildCallChatDocuments", () => {
  it.effect("indexes the chat messages that carry text under their author", () =>
    Effect.gen(function* () {
      const chat = yield* readableCallChat(CALL_ROW.chatMessages);

      expect(buildCallChatDocuments({ call: CALL_ROW, chat, title: "Launch plan" })).toStrictEqual([
        {
          ...CALL_FIELDS,
          id: "callchat_chat-1",
          kind: "chat",
          text: "Here is the launch doc.",
          createdAt: callEpochMs(3000),
          speakerName: "Sam",
          speakerProbable: false,
          speakerMemberId: null,
          segmentSeq: null,
          startMs: null,
          messageId: "chat-1",
        },
      ]);
    }),
  );

  it.effect("indexes a mention and a link as readable text and skips an unreadable message", () =>
    Effect.gen(function* () {
      const chat = yield* readableCallChat([
        {
          id: "chat-6",
          participantId: "participant-sam",
          body: BROKEN_CHAT_BODY,
          createdAt: new Date(CALL_ORIGIN_MS + 2000),
        },
        {
          id: "chat-7",
          participantId: "participant-sam",
          body: MENTION_LINK_CHAT_BODY,
          createdAt: new Date(CALL_ORIGIN_MS + 3000),
        },
      ]);
      const documents = buildCallChatDocuments({ call: CALL_ROW, chat, title: "Launch plan" });

      expect(documents.map(({ id, text }) => ({ id, text }))).toStrictEqual([
        { id: "callchat_chat-7", text: MENTION_LINK_CHAT_TEXT },
      ]);
      expect(documents.map(({ text }) => text).join("\n")).not.toContain('"type":"doc"');
    }),
  );

  it.effect("splits a long chat message into numbered parts of the same message", () =>
    Effect.gen(function* () {
      const chat = yield* readableCallChat([
        {
          id: "chat-9",
          participantId: "participant-sam",
          body: chatBody(words(0, 150)),
          createdAt: new Date(CALL_ORIGIN_MS + 3000),
        },
      ]);
      const documents = buildCallChatDocuments({ call: CALL_ROW, chat, title: "Launch plan" });

      expect(documents.map(({ id, messageId }) => ({ id, messageId }))).toStrictEqual([
        { id: "callchat_chat-9", messageId: "chat-9" },
        { id: "callchat_chat-9_p1", messageId: "chat-9" },
      ]);
      expect(documents[1]?.text).toBe(words(88, 62));
    }),
  );
});
