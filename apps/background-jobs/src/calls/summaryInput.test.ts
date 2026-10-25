import type { CallSummarySource } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { summaryHandleGroups } from "@reintersect/calls";
import { buildCallSummaryInput, callSummarySourceHandles } from "./summaryInput";

const participant = (
  id: string,
  kind: "member" | "guest" | "agent",
  email: string | null,
  joinedAtMs: number,
) => ({
  id,
  kind,
  memberId: kind === "member" ? `member-${id}` : null,
  name: id,
  email,
  joinedAtMs,
  createdAtMs: joinedAtMs,
});

const source: CallSummarySource = {
  workspaceName: "Reintersect",
  callTitle: "Renewal call",
  callDate: "2026-09-22",
  workspaceEmailDomain: "reintersect.com",
  creatorMemberId: "member-mara",
  participants: [
    participant("mara", "member", null, 1),
    participant("lena", "guest", "Lena@Northwind.com", 2),
    participant("sam", "guest", "sam@gmail.com", 3),
    participant("kim", "guest", "kim@reintersect.com", 4),
    participant("listener", "agent", null, 5),
  ],
  chat: [{ participantId: "lena", atMs: 61_000, text: "Quote attached" }],
  segments: [{ seq: 0, participantId: "mara", startMs: 1000, text: "Welcome." }],
  liveItems: [],
  timelineOriginMs: 1000,
  durationSeconds: 600,
};

describe("buildCallSummaryInput", () => {
  it("keeps only the room and gives guests their company email domain", () => {
    const input = buildCallSummaryInput(source);

    expect(input).toMatchObject({
      workspaceName: "Reintersect",
      callTitle: "Renewal call",
      callDate: "2026-09-22",
      workspaceEmailDomain: "reintersect.com",
      chat: [{ name: "lena", atMs: 60_000, text: "Quote attached" }],
    });
    expect(input.participants).toEqual([
      { handle: "m1", name: "mara", kind: "member", startedTheCall: true, emailDomain: null },
      {
        handle: "g1",
        name: "lena",
        kind: "guest",
        startedTheCall: false,
        emailDomain: "northwind.com",
      },
      { handle: "g2", name: "sam", kind: "guest", startedTheCall: false, emailDomain: null },
      {
        handle: "g3",
        name: "kim",
        kind: "guest",
        startedTheCall: false,
        emailDomain: "reintersect.com",
      },
    ]);
    expect(Object.keys(input)).not.toContain("conversationBody");
    expect(Object.keys(input)).not.toContain("replies");
  });

  it("keeps struck candidates apart and marks an owner a person set", () => {
    const input = buildCallSummaryInput({
      ...source,
      liveItems: [
        {
          kind: "action",
          seq: 0,
          ownerParticipantId: "sam",
          ownerSetOnCall: true,
          struck: false,
          addresseeName: null,
          text: "Send the renewal quote",
        },
        {
          kind: "note",
          seq: 0,
          ownerParticipantId: null,
          ownerSetOnCall: true,
          struck: true,
          addresseeName: "Austin",
          text: "Check out the calls feature",
        },
      ],
    });

    expect(input.liveItems).toEqual([
      {
        kind: "action",
        seq: 0,
        ownerHandle: "g2",
        ownerSetOnCall: true,
        addresseeName: null,
        text: "Send the renewal quote",
      },
    ]);
    expect(input.struckLiveItems).toEqual([
      {
        kind: "note",
        seq: 0,
        ownerHandle: null,
        ownerSetOnCall: false,
        addresseeName: "Austin",
        text: "Check out the calls feature",
      },
    ]);
  });

  it("gives heard live candidates the summary handles of their owners", () => {
    const input = buildCallSummaryInput({
      ...source,
      liveItems: [
        {
          kind: "action",
          seq: 0,
          ownerParticipantId: "sam",
          ownerSetOnCall: false,
          struck: false,
          addresseeName: null,
          text: "Send the renewal quote",
        },
        {
          kind: "note",
          seq: 0,
          ownerParticipantId: null,
          ownerSetOnCall: false,
          struck: false,
          addresseeName: "Austin",
          text: "Check out the calls feature",
        },
        {
          kind: "ask",
          seq: 0,
          ownerParticipantId: "listener",
          ownerSetOnCall: false,
          struck: false,
          addresseeName: null,
          text: "Pull last month's churn",
        },
      ],
    });

    expect(input.liveItems).toEqual([
      {
        kind: "action",
        seq: 0,
        ownerHandle: "g2",
        ownerSetOnCall: false,
        addresseeName: null,
        text: "Send the renewal quote",
      },
      {
        kind: "note",
        seq: 0,
        ownerHandle: null,
        ownerSetOnCall: false,
        addresseeName: "Austin",
        text: "Check out the calls feature",
      },
      {
        kind: "ask",
        seq: 0,
        ownerHandle: null,
        ownerSetOnCall: false,
        addresseeName: null,
        text: "Pull last month's churn",
      },
    ]);
  });
});

describe("callSummarySourceHandles", () => {
  it("stores the participants behind every handle the prompt used", () => {
    const { participants } = buildCallSummaryInput(source);

    expect(summaryHandleGroups(callSummarySourceHandles(source))).toStrictEqual({
      m1: ["mara"],
      g1: ["lena"],
      g2: ["sam"],
      g3: ["kim"],
    });
    expect(Array.from(participants, ({ handle }) => handle)).toStrictEqual([
      "m1",
      "g1",
      "g2",
      "g3",
    ]);
  });
});
