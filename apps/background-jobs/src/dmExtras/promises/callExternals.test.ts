import type { CallSummary } from "@reintersect/calls";
import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import {
  callPersonPromises,
  externalPersonIds,
  promiseExternalCounterparts,
} from "./callExternals.ts";

const JOINED_AT = new Date("2026-10-22T09:00:00.000Z");

const participant = (
  id: string,
  overrides: Partial<Parameters<typeof externalPersonIds>[0][number]>,
): Parameters<typeof externalPersonIds>[0][number] => ({
  id,
  kind: "member",
  memberId: null,
  personId: null,
  firstJoinedAt: JOINED_AT,
  createdAt: JOINED_AT,
  voiceResolution: null,
  person: null,
  ...overrides,
});

const PARTICIPANTS = [
  participant("participant_bruno", { memberId: "mem_bruno", personId: "person_bruno" }),
  participant("participant_fabia", {
    memberId: "mem_fabia",
    personId: "person_fabia",
    firstJoinedAt: new Date("2026-10-22T09:01:00.000Z"),
  }),
  participant("participant_sam", {
    kind: "guest",
    personId: "person_sam",
    firstJoinedAt: new Date("2026-10-22T09:02:00.000Z"),
    person: { kind: "external", mergedIntoId: null, memberId: null },
  }),
  participant("participant_voice_dana", {
    kind: "voice",
    personId: "person_dana_old",
    firstJoinedAt: new Date("2026-10-22T09:03:00.000Z"),
    voiceResolution: "auto",
    person: { kind: "external", mergedIntoId: "person_dana", memberId: null },
  }),
];

const LINES = [
  { seq: 1, participantId: "participant_fabia", text: "Sam, can you send the questionnaire?" },
  { seq: 2, participantId: "participant_sam", text: "Yes, I'll send it by Friday." },
  { seq: 3, participantId: "participant_voice_dana", text: "And I'll share the pilot budget." },
  { seq: 4, participantId: "participant_bruno", text: "I'll write up the plan." },
];

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Security review with Northwind",
  overview: { text: "Northwind will send their answers.", cites: ["s1"] },
  purposes: ["sync"],
  counterpart: { name: "Northwind" },
  nextSteps: [
    { text: "Send the security questionnaire", owner: "g1", due: "2026-10-24", cites: ["s2"] },
    { text: "Share the pilot budget", owner: "g2", due: null, cites: ["s3"] },
    { text: "Write up the plan", owner: "m1", due: null, cites: ["s4"] },
    { text: "Book the follow up", owner: null, due: null, cites: ["s4"] },
  ],
  topics: [],
};

describe("externalPersonIds", () => {
  it("keeps outside people on the call, through a merge, and never members", () => {
    expect(externalPersonIds(PARTICIPANTS)).toStrictEqual(["person_sam", "person_dana"]);
  });
});

describe("callPersonPromises", () => {
  it("turns next steps owned by a guest or an outside voice into their promises, a guessed voice's as probable", () => {
    expect(
      callPersonPromises({
        callId: "call_1",
        organizerId: "mem_bruno",
        summary: SUMMARY,
        participants: PARTICIPANTS,
        lines: LINES,
      }),
    ).toStrictEqual([
      {
        personId: "person_sam",
        probable: false,
        text: "Send the security questionnaire",
        dueAt: new Date("2026-10-24T00:00:00.000Z"),
        owedToMemberId: "mem_fabia",
        quote: "Yes, I'll send it by Friday.",
        sourceKey: "call:call_1:2",
      },
      {
        personId: "person_dana",
        probable: true,
        text: "Share the pilot budget",
        dueAt: null,
        owedToMemberId: "mem_fabia",
        quote: "And I'll share the pilot budget.",
        sourceKey: "call:call_1:3",
      },
    ]);
  });

  it("owes a promise to the organiser when no member spoke before it", () => {
    expect(
      callPersonPromises({
        callId: "call_1",
        organizerId: "mem_bruno",
        summary: SUMMARY,
        participants: PARTICIPANTS,
        lines: LINES.slice(1),
      }).map(({ owedToMemberId }) => owedToMemberId),
    ).toStrictEqual(["mem_bruno", "mem_bruno"]);
  });
});

describe("promiseExternalCounterparts", () => {
  const externals = [
    { participantId: "participant_sam", personId: "person_sam", name: "Sam Lee" },
    { participantId: "participant_dana", personId: "person_dana", name: "Dana Okafor" },
  ];
  const turn = (seq: number, participantId: string, text: string) => ({
    id: `call_1:${seq}`,
    participantId,
    text,
  });
  const turns = [
    turn(0, "participant_dana", "Our budget question is still open."),
    turn(1, "participant_bruno", "Let's talk about pricing first."),
    turn(2, "participant_fabia", "Agreed, pricing first."),
    turn(3, "participant_bruno", "Fine."),
    turn(4, "participant_sam", "Can you send the deck?"),
    turn(5, "participant_bruno", "I'll send the deck tonight."),
    turn(6, "participant_fabia", "Moving on."),
    turn(7, "participant_bruno", "Next item."),
    turn(8, "participant_fabia", "The roadmap is fine."),
    turn(9, "participant_fabia", "And I'll ask Dana about the budget later."),
    turn(10, "participant_bruno", "Great."),
  ];

  it("names the outsider who spoke around the promise, not everyone on the call", () => {
    expect(promiseExternalCounterparts({ turns, externals, lineId: "call_1:5" })).toStrictEqual([
      "person_sam",
    ]);
  });

  it("names an outsider the promise addresses by name", () => {
    expect(promiseExternalCounterparts({ turns, externals, lineId: "call_1:9" })).toStrictEqual([
      "person_dana",
    ]);
  });

  it("names nobody for a line it cannot find", () => {
    expect(promiseExternalCounterparts({ turns, externals, lineId: "call_1:99" })).toStrictEqual(
      [],
    );
  });
});
