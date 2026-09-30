import type { CallSummarySource } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { buildCallSummaryInput } from "./summaryInput";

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
});
