import { summaryHandlesByParticipant } from "@reintersect/calls";
import { describe, expect, it } from "vitest";
import {
  CALL_JOIN_WINDOW_MS,
  type CallStateInput,
  deriveCallCardState,
  joinedParticipants,
  participantHandles,
  summaryHandles,
} from "./callCardState";
import {
  formatCallLength,
  formatDurationMinutes,
  formatPeople,
  formatScheduledFor,
  formatStartsIn,
} from "./callFormat";

const NOW = Date.UTC(2026, 8, 24, 15, 0);

const call = (overrides: Partial<CallStateInput>): CallStateInput => ({
  status: "scheduled",
  scheduledFor: null,
  startedAt: null,
  presentCount: 0,
  processingStatus: "pending",
  recapDeletedAt: null,
  ...overrides,
});

describe("deriveCallCardState", () => {
  it("hides cancelled calls and instant calls nobody started", () => {
    expect(deriveCallCardState(call({ status: "cancelled" }), NOW)).toBe("hidden");
    expect(deriveCallCardState(call({}), NOW)).toBe("hidden");
  });

  it("splits live calls by presence", () => {
    expect(deriveCallCardState(call({ status: "live", presentCount: 3 }), NOW)).toBe("live");
    expect(deriveCallCardState(call({ status: "live", presentCount: 0 }), NOW)).toBe("live_empty");
  });

  it("opens the join window fifteen minutes before the start", () => {
    const later = call({ scheduledFor: NOW + CALL_JOIN_WINDOW_MS + 1 });
    const soon = call({ scheduledFor: NOW + CALL_JOIN_WINDOW_MS });

    expect(deriveCallCardState(later, NOW)).toBe("scheduled");
    expect(deriveCallCardState(soon, NOW)).toBe("scheduled_joinable");
    expect(deriveCallCardState(call({ scheduledFor: NOW - 60_000 }), NOW)).toBe(
      "scheduled_joinable",
    );
  });

  it.each([
    ["pending", "ended_working"],
    ["transcribing", "ended_working"],
    ["summarizing", "ended_working"],
    ["ready", "ended_summary"],
    ["skipped", "ended_no_transcript"],
    ["failed", "ended_failed"],
  ] as const)("maps an ended call processing %s to %s", (processingStatus, state) => {
    expect(deriveCallCardState(call({ status: "ended", processingStatus }), NOW)).toBe(state);
  });

  it("marks an ended call whose recap was deleted, whatever its processing said", () => {
    expect(
      deriveCallCardState(
        call({ status: "ended", processingStatus: "ready", recapDeletedAt: NOW }),
        NOW,
      ),
    ).toBe("ended_recap_deleted");
  });
});

describe("summary handles", () => {
  const participants = [
    { id: "guest-late", kind: "guest", firstJoinedAt: 30, createdAt: 1 },
    { id: "member-second", kind: "member", firstJoinedAt: 20, createdAt: 5 },
    { id: "member-first", kind: "member", firstJoinedAt: 10, createdAt: 9 },
    { id: "member-invited", kind: "member", firstJoinedAt: null, createdAt: 0 },
    { id: "guest-early", kind: "guest", firstJoinedAt: 10, createdAt: 2 },
  ] as const;
  const handled = participants.map((participant) => ({
    ...participant,
    memberId: participant.kind === "member" ? `member:${participant.id}` : null,
    personId: null,
  }));

  it("orders joiners by first join, then creation, and hands out member handles first", () => {
    expect(joinedParticipants(participants).map(({ id }) => id)).toEqual([
      "guest-early",
      "member-first",
      "member-second",
      "guest-late",
    ]);
    expect(Object.fromEntries(summaryHandles(handled, undefined))).toStrictEqual({
      m1: "member-first",
      m2: "member-second",
      g1: "guest-early",
      g2: "guest-late",
    });
  });

  it("hands people from a connected workspace guest handles in join order", () => {
    const withExternal = [
      ...handled,
      {
        id: "external-dana",
        kind: "external" as const,
        firstJoinedAt: 15,
        createdAt: 3,
        memberId: null,
        personId: null,
      },
    ];

    expect(Object.fromEntries(summaryHandles(withExternal, undefined))).toStrictEqual({
      m1: "member-first",
      m2: "member-second",
      g1: "guest-early",
      g2: "external-dana",
      g3: "guest-late",
    });
  });

  it("matches the server's handles for room voices", () => {
    const room = [
      {
        id: "bruno-laptop",
        kind: "member" as const,
        firstJoinedAt: 0,
        createdAt: 0,
        memberId: "member-bruno",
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
    const server = summaryHandlesByParticipant({
      participants: room.map((participant) => ({
        ...participant,
        personMemberId: participant.person?.memberId ?? null,
      })),
      speakerIds: new Set(["bruno-room-voice", "unknown-room-voice"]),
    });

    expect(Object.fromEntries(summaryHandles(room, undefined))).toStrictEqual({
      m1: "bruno-laptop",
      g1: "unknown-room-voice",
    });
    expect(server.get("bruno-room-voice")).toBe("m1");
    expect(server.get("unknown-room-voice")).toBe("g1");
  });

  it("prefers the handles stored with the summary", () => {
    const stored = { m1: ["member-second"], m2: ["member-first"], g1: ["guest-late"] };

    expect(Object.fromEntries(summaryHandles(handled, stored))).toStrictEqual({
      m1: "member-second",
      m2: "member-first",
      g1: "guest-late",
    });
    expect(participantHandles(handled, stored).get("guest-early")).toBeUndefined();
  });
});

describe("call formatting", () => {
  it("labels the scheduled day relative to today", () => {
    const options = { nowMs: NOW, timeZone: "UTC", locale: "en-US" };

    expect(formatScheduledFor({ ...options, scheduledFor: NOW + 60 * 60_000 })).toBe(
      "Today 4:00 PM",
    );
    expect(formatScheduledFor({ ...options, scheduledFor: NOW + 24 * 60 * 60_000 })).toBe(
      "Tomorrow 3:00 PM",
    );
    expect(formatScheduledFor({ ...options, scheduledFor: NOW + 3 * 24 * 60 * 60_000 })).toBe(
      "Sun 3:00 PM",
    );
    expect(formatScheduledFor({ ...options, scheduledFor: NOW + 20 * 24 * 60 * 60_000 })).toBe(
      "Oct 14 3:00 PM",
    );
  });

  it("formats lengths, counts and countdowns", () => {
    expect(formatDurationMinutes(30)).toBe("30 min");
    expect(formatDurationMinutes(90)).toBe("1 hr 30 min");
    expect(formatCallLength(1452)).toBe("24 min");
    expect(formatCallLength(20)).toBe("Under a minute");
    expect(formatPeople(1)).toBe("1 person");
    expect(formatPeople(4)).toBe("4 people");
    expect(formatStartsIn(NOW + 12 * 60_000, NOW)).toBe("Starts in 12 min");
    expect(formatStartsIn(NOW - 1, NOW)).toBe("Starts now");
  });
});
