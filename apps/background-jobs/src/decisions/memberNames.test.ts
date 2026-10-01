import { describe, expect, it } from "@effect/vitest";
import { resolveDecisionMemberNames } from "#decisions/memberNames";

const candidates = [
  { memberId: "fabia-1", displayName: "Fabia Smith" },
  { memberId: "fabia-2", displayName: "Fabia Jones" },
];

const text = (value: string) => [{ type: "text" as const, text: value }];

describe("decision member names", () => {
  it("keeps ambiguous authored names out of members to add", () => {
    expect(
      resolveDecisionMemberNames({
        messageSegments: [text("Fabia owns the task.")],
        knownMemberIds: ["fabia-1"],
        candidates,
      }),
    ).toEqual({ membersToAdd: [], ambiguousNames: ["Fabia"], memberNameMatches: [] });
  });

  it("adds a uniquely named nonparticipant from an authored full name", () => {
    expect(
      resolveDecisionMemberNames({
        messageSegments: [text("Fabia Smith owns the task.")],
        knownMemberIds: [],
        candidates,
      }),
    ).toEqual({
      membersToAdd: [candidates[0]],
      ambiguousNames: [],
      memberNameMatches: [{ name: "Fabia Smith", memberId: "fabia-1" }],
    });
  });

  it("binds Tim to Tim even when Timothy is already a conversation member", () => {
    const tim = { memberId: "tim", displayName: "Tim" };
    const timothy = { memberId: "timothy", displayName: "Timothy Jones" };

    expect(
      resolveDecisionMemberNames({
        messageSegments: [text("Tim owns the task.")],
        knownMemberIds: [timothy.memberId],
        candidates: [tim, timothy],
      }),
    ).toEqual({
      membersToAdd: [tim],
      ambiguousNames: [],
      memberNameMatches: [{ name: "Tim", memberId: "tim" }],
    });
  });
});
