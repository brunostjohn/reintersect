import type { MemberResult } from "#evals/chatImport/memberMatching/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { rescoreMembers } from "#evals/chatImport/memberMatching/rescore";

const stored = (memberId: string, picked: string | null) =>
  ({
    run: 1,
    caseId: "ambiguity-sam-fits-two",
    memberId,
    memberName: memberId,
    categories: ["equal-fit"],
    gold: null,
    shortlist: [],
    labels: {},
    picked,
    confidence: "high",
    answeredBy: "llm",
    jevFallback: false,
    invalid: false,
    costUsd: 0,
    jevInputTokens: 0,
    jevSignals: null,
    guard: null,
    suggestedHigh: picked,
    suggestedMedium: picked,
  }) satisfies MemberResult;

const MEMBERS = [stored("m1", "u1"), stored("m2", "u2")];

const suggestions = (rescored: ReturnType<typeof rescoreMembers>) =>
  Array.map(rescored, ({ result, vetoed }) => [
    result.memberId,
    result.guard,
    vetoed,
    result.suggestedHigh,
  ]);

describe("rescoreMembers", () => {
  it("re-applies the guards to the stored answers", () => {
    expect(
      suggestions(
        rescoreMembers({
          members: MEMBERS,
          guards: true,
          partner: Option.none(),
          partnerMinSame: 0,
        }),
      ),
    ).toEqual([
      ["m1", "fitsAnotherMember", false, null],
      ["m2", null, false, "u2"],
    ]);
  });

  it("keeps every stored answer with the guards off", () => {
    expect(
      suggestions(
        rescoreMembers({
          members: MEMBERS,
          guards: false,
          partner: Option.none(),
          partnerMinSame: 0,
        }),
      ),
    ).toEqual([
      ["m1", null, false, "u1"],
      ["m2", null, false, "u2"],
    ]);
  });

  it("vetoes a pick the partner run did not make", () => {
    expect(
      suggestions(
        rescoreMembers({
          members: MEMBERS,
          guards: false,
          partner: Option.some([stored("m1", "u1"), stored("m2", null)]),
          partnerMinSame: 0,
        }),
      ),
    ).toEqual([
      ["m1", null, false, "u1"],
      ["m2", null, true, null],
    ]);
  });
});
