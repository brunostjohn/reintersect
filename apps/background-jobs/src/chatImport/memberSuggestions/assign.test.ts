import type { MatchDecision } from "#chatImport/memberSuggestions/types";
import { describe, expect, it } from "@effect/vitest";
import { assignSuggestions } from "#chatImport/memberSuggestions/assign";

const decision = (memberId: string, personId: string | null) =>
  ({ memberId, personId, confidence: "high" }) satisfies MatchDecision;

describe("assignSuggestions", () => {
  it("keeps picks at or above the floor", () => {
    const decisions = [
      decision("m1", "u1"),
      { ...decision("m2", "u2"), confidence: "medium" as const },
      { ...decision("m3", "u3"), confidence: "low" as const },
      decision("m4", null),
    ];

    expect(assignSuggestions({ decisions, floor: "high" })).toEqual([
      { personId: "u1", memberId: "m1" },
    ]);
    expect(assignSuggestions({ decisions, floor: "medium" })).toEqual([
      { personId: "u1", memberId: "m1" },
      { personId: "u2", memberId: "m2" },
    ]);
  });

  it("drops a person picked by two members for both of them", () => {
    const decisions = [decision("m1", "u1"), decision("m2", "u1"), decision("m3", "u3")];

    expect(assignSuggestions({ decisions, floor: "high" })).toEqual([
      { personId: "u3", memberId: "m3" },
    ]);
  });

  it("drops a member with two picks", () => {
    const decisions = [decision("m1", "u1"), decision("m1", "u2")];

    expect(assignSuggestions({ decisions, floor: "high" })).toEqual([]);
  });

  it("ignores a conflicting pick below the floor", () => {
    const decisions = [
      decision("m1", "u1"),
      { ...decision("m2", "u1"), confidence: "low" as const },
    ];

    expect(assignSuggestions({ decisions, floor: "high" })).toEqual([
      { personId: "u1", memberId: "m1" },
    ]);
  });
});
