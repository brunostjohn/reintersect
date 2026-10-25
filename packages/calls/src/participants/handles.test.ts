import type { SummaryHandleParticipant } from "./types";
import { describe, expect, it } from "@effect/vitest";
import {
  participantIdByHandle,
  resolveSummaryHandles,
  sameHandleCredits,
  summaryHandleCredits,
  summaryHandleGroups,
  summaryHandlesByParticipant,
} from "./handles";

const at = (seconds: number) => new Date(Date.UTC(2026, 9, 22, 10, 0, seconds));

const participant = (
  id: string,
  overrides: Partial<SummaryHandleParticipant> = {},
): SummaryHandleParticipant => ({
  id,
  kind: "member",
  firstJoinedAt: at(0),
  createdAt: at(0),
  memberId: null,
  personId: null,
  personMemberId: null,
  ...overrides,
});

const roomVoice = (id: string, overrides: Partial<SummaryHandleParticipant> = {}) =>
  participant(id, { kind: "voice", firstJoinedAt: null, ...overrides });

describe("summaryHandlesByParticipant", () => {
  it("gives members and guests their own handles in join order", () => {
    const handles = summaryHandlesByParticipant({
      participants: [
        participant("fabia", { memberId: "member-fabia", firstJoinedAt: at(30) }),
        participant("bruno", { memberId: "member-bruno" }),
        participant("greta", { kind: "guest", firstJoinedAt: at(10) }),
        participant("agent", { kind: "agent" }),
      ],
      speakerIds: new Set(),
    });

    expect(Object.fromEntries(handles)).toStrictEqual({ bruno: "m1", fabia: "m2", greta: "g1" });
  });

  it("gives a member auto-identified on the room device one member handle", () => {
    const handles = summaryHandlesByParticipant({
      participants: [
        participant("bruno", { memberId: "member-bruno" }),
        roomVoice("room-voice-0", {
          personId: "person-bruno",
          personMemberId: "member-bruno",
          createdAt: at(5),
        }),
        participant("fabia", { memberId: "member-fabia", firstJoinedAt: at(20) }),
      ],
      speakerIds: new Set(["room-voice-0"]),
    });

    expect(Object.fromEntries(handles)).toStrictEqual({
      bruno: "m1",
      "room-voice-0": "m1",
      fabia: "m2",
    });
  });

  it("gives a member heard only on the room device a member handle", () => {
    const handles = summaryHandlesByParticipant({
      participants: [
        participant("fabia", { memberId: "member-fabia" }),
        roomVoice("room-voice-0", { personId: "person-bruno", personMemberId: "member-bruno" }),
      ],
      speakerIds: new Set(),
    });

    expect(Object.fromEntries(handles)).toStrictEqual({ fabia: "m1", "room-voice-0": "m2" });
  });

  it("groups an external person's voices and numbers every unresolved voice", () => {
    const handles = summaryHandlesByParticipant({
      participants: [
        participant("bruno", { memberId: "member-bruno" }),
        participant("sam-guest", { kind: "guest", personId: "person-sam", firstJoinedAt: at(3) }),
        roomVoice("room-voice-1", { personId: "person-sam", createdAt: at(8) }),
        roomVoice("room-voice-2", { createdAt: at(9) }),
        roomVoice("room-voice-3", { createdAt: at(12) }),
      ],
      speakerIds: new Set(["room-voice-1", "room-voice-2"]),
    });

    expect(Object.fromEntries(handles)).toStrictEqual({
      bruno: "m1",
      "sam-guest": "g1",
      "room-voice-1": "g1",
      "room-voice-2": "g2",
      "room-voice-3": "g3",
    });
  });

  it("numbers a room voice that spoke but never joined without the transcript", () => {
    const participants = [
      participant("bruno", { memberId: "member-bruno" }),
      roomVoice("room-voice-0", { createdAt: at(4) }),
    ];

    expect(
      Object.fromEntries(summaryHandlesByParticipant({ participants, speakerIds: new Set() })),
    ).toStrictEqual(
      Object.fromEntries(
        summaryHandlesByParticipant({ participants, speakerIds: new Set(["room-voice-0"]) }),
      ),
    );
    expect(
      summaryHandlesByParticipant({ participants, speakerIds: new Set() }).get("room-voice-0"),
    ).toBe("g1");
  });

  it("accepts epoch milliseconds as well as dates", () => {
    const handles = summaryHandlesByParticipant({
      participants: [
        participant("late", { memberId: "member-late", firstJoinedAt: 30_000, createdAt: 0 }),
        participant("early", { memberId: "member-early", firstJoinedAt: 10_000, createdAt: 0 }),
      ],
      speakerIds: new Set(),
    });

    expect(Object.fromEntries(handles)).toStrictEqual({ early: "m1", late: "m2" });
  });

  it("leaves out invited people who never joined or spoke", () => {
    const handles = summaryHandlesByParticipant({
      participants: [
        participant("bruno", { memberId: "member-bruno" }),
        participant("invited", { memberId: "member-invited", firstJoinedAt: null }),
        participant("greta", { kind: "guest", firstJoinedAt: null }),
      ],
      speakerIds: new Set(["greta"]),
    });

    expect(Object.fromEntries(handles)).toStrictEqual({ bruno: "m1", greta: "g1" });
  });
});

describe("participantIdByHandle", () => {
  it("resolves a shared handle to the person's own row before their room voice", () => {
    const owners = participantIdByHandle({
      participants: [
        roomVoice("room-voice-0", { personMemberId: "member-bruno", createdAt: at(1) }),
        participant("bruno", { memberId: "member-bruno", createdAt: at(2) }),
        roomVoice("room-voice-1", { createdAt: at(3) }),
      ],
      speakerIds: new Set(),
      stored: undefined,
    });

    expect(Object.fromEntries(owners)).toStrictEqual({ m1: "bruno", g1: "room-voice-1" });
  });

  it("resolves owners from the stored map", () => {
    const owners = participantIdByHandle({
      participants: [
        participant("bruno", { memberId: "member-bruno" }),
        roomVoice("room-voice-0", { personMemberId: "member-bruno", createdAt: at(1) }),
      ],
      speakerIds: new Set(),
      stored: { m1: ["bruno"], g1: ["room-voice-0"] },
    });

    expect(Object.fromEntries(owners)).toStrictEqual({ m1: "bruno", g1: "room-voice-0" });
  });
});

describe("resolveSummaryHandles", () => {
  const relabeled = [
    participant("bruno", { memberId: "member-bruno" }),
    participant("fabia", { memberId: "member-fabia", firstJoinedAt: at(20) }),
    roomVoice("room-voice-0", {
      personId: "person-fabia",
      personMemberId: "member-fabia",
      createdAt: at(5),
    }),
  ];

  it("computes the handles of a v2 summary that has no stored map", () => {
    const speakerIds = new Set(["room-voice-0"]);

    expect(
      Object.fromEntries(
        resolveSummaryHandles({ participants: relabeled, speakerIds, stored: undefined }),
      ),
    ).toStrictEqual(
      Object.fromEntries(summaryHandlesByParticipant({ participants: relabeled, speakerIds })),
    );
  });

  it("keeps the stored v3 map when a relabel would regroup the humans", () => {
    const stored = { m1: ["bruno"], m2: ["fabia"], g1: ["room-voice-0"] };

    expect(
      Object.fromEntries(
        summaryHandlesByParticipant({ participants: relabeled, speakerIds: new Set() }),
      ),
    ).toStrictEqual({ bruno: "m1", fabia: "m2", "room-voice-0": "m2" });
    expect(
      Object.fromEntries(
        resolveSummaryHandles({ participants: relabeled, speakerIds: new Set(), stored }),
      ),
    ).toStrictEqual({ bruno: "m1", fabia: "m2", "room-voice-0": "g1" });
  });
});

describe("summaryHandleGroups", () => {
  it("groups every participant under its handle for storage", () => {
    const handles = summaryHandlesByParticipant({
      participants: [
        participant("bruno", { memberId: "member-bruno" }),
        roomVoice("room-voice-0", { personMemberId: "member-bruno", createdAt: at(5) }),
        roomVoice("room-voice-1", { createdAt: at(6) }),
      ],
      speakerIds: new Set(),
    });

    expect(summaryHandleGroups(handles)).toStrictEqual({
      m1: ["bruno", "room-voice-0"],
      g1: ["room-voice-1"],
    });
  });
});

describe("summaryHandleCredits", () => {
  const handles = new Map([
    ["bruno", "m1"],
    ["room-voice-0", "m1"],
    ["room-voice-1", "g1"],
    ["greta", "g2"],
  ]);

  const credit = (id: string, memberId: string | null, personRootId: string | null = null) => ({
    id,
    memberId,
    personRootId,
  });

  it("credits each handle with its distinct member, person or participant keys, sorted", () => {
    expect(
      summaryHandleCredits({
        handles,
        participants: [
          credit("room-voice-0", "member-bruno", "person-bruno"),
          credit("bruno", "member-bruno"),
          credit("room-voice-1", null),
          credit("greta", null, "person-greta"),
          credit("agent", null),
        ],
      }),
    ).toStrictEqual({
      m1: ["member-bruno"],
      g1: ["room-voice-1"],
      g2: ["person-greta"],
    });
  });

  it("tells a relabel to someone else apart from a confirm of the same person", () => {
    const stored = summaryHandleCredits({
      handles,
      participants: [credit("bruno", "member-bruno"), credit("room-voice-0", "member-bruno")],
    });
    const confirmed = summaryHandleCredits({
      handles,
      participants: [
        credit("bruno", "member-bruno"),
        credit("room-voice-0", "member-bruno", "person-bruno"),
      ],
    });
    const relabeled = summaryHandleCredits({
      handles,
      participants: [credit("bruno", "member-bruno"), credit("room-voice-0", "member-fabia")],
    });

    expect(sameHandleCredits(stored, confirmed)).toBe(true);
    expect(relabeled).toStrictEqual({ m1: ["member-bruno", "member-fabia"] });
    expect(sameHandleCredits(stored, relabeled)).toBe(false);
  });
});
