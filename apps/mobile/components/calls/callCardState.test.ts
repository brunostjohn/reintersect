/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { CallSummary } from "./callSummary";
import { summaryHandlesByParticipant } from "@reintersect/calls";
import { participantHandles, probableStepKeys, summaryHandles } from "./callCardState";

const ROOM = [
  {
    id: "bruno-laptop",
    kind: "member" as const,
    firstJoinedAt: 0,
    createdAt: 0,
    memberId: "member-bruno",
    personId: null,
  },
  {
    id: "dana-guest",
    kind: "external" as const,
    firstJoinedAt: 4,
    createdAt: 4,
    memberId: null,
    personId: null,
  },
  {
    id: "bruno-room-voice",
    kind: "voice" as const,
    firstJoinedAt: null,
    createdAt: 5,
    memberId: null,
    personId: "person-bruno",
    person: { memberId: "member-bruno" },
  },
  {
    id: "unknown-room-voice",
    kind: "voice" as const,
    firstJoinedAt: null,
    createdAt: 6,
    memberId: null,
    personId: null,
    person: null,
  },
];

it("gives a member heard on the room device one member handle", () => {
  expect(Object.fromEntries(summaryHandles(ROOM, undefined))).toStrictEqual({
    m1: "bruno-laptop",
    g1: "dana-guest",
    g2: "unknown-room-voice",
  });
});

it("resolves every handle the server hands out, including a voice that never joined", () => {
  const server = summaryHandlesByParticipant({
    participants: ROOM.map((participant) => ({
      ...participant,
      personMemberId: participant.person?.memberId ?? null,
    })),
    speakerIds: new Set(["bruno-room-voice", "unknown-room-voice"]),
  });
  const mobile = summaryHandles(ROOM, undefined);

  expect([...new Set(server.values())].sort()).toEqual([...mobile.keys()].sort());
  expect(server.get(mobile.get("g2") ?? "")).toBe("g2");
});

it("prefers the handles stored with the summary over a regrouped room", () => {
  const stored = { m1: ["bruno-laptop"], g1: ["dana-guest"], g2: ["bruno-room-voice"] };

  expect(Object.fromEntries(summaryHandles(ROOM, stored))).toStrictEqual({
    m1: "bruno-laptop",
    g1: "dana-guest",
    g2: "bruno-room-voice",
  });
  expect(participantHandles(ROOM, stored).get("unknown-room-voice")).toBeUndefined();
});

it("marks a next step probable when only the guessed room voice said its cited line", () => {
  const resolutions: Record<string, "auto" | "pending" | null> = {
    "bruno-room-voice": "auto",
    "unknown-room-voice": "pending",
  };
  const summary: CallSummary = {
    headline: "Launch",
    overview: { text: "The launch moved.", cites: ["s1"] },
    purposes: ["sync"],
    counterpart: null,
    nextSteps: [
      { text: "Send the deck", owner: "m1", due: null, cites: ["s2"] },
      { text: "Book the room", owner: "m1", due: null, cites: ["s1"] },
      { text: "Share the pricing", owner: "g1", due: null, cites: ["s3"] },
    ],
    topics: [],
  };

  expect(
    probableStepKeys({
      participants: ROOM.map((participant) => ({
        ...participant,
        voiceResolution: resolutions[participant.id] ?? null,
      })),
      summary,
      segments: [
        { seq: 1, participantId: "bruno-laptop" },
        { seq: 2, participantId: "bruno-room-voice" },
        { seq: 3, participantId: "dana-guest" },
      ],
    }),
  ).toStrictEqual(new Set(["n:0"]));
});
