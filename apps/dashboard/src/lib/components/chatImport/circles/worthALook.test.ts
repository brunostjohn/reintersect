import { describe, expect, it } from "vitest";
import { reviewCandidates, reviewImpact } from "./worthALook";

const flagged = (name: string, people: number, recentMessageCount: number | null) => ({
  id: name,
  name,
  needsReview: true,
  memberSourceIds: Array.from({ length: people }, (_, index) => `U${index}`),
  recentMessageCount,
});

describe("reviewImpact", () => {
  it("weighs people by recent activity and treats unknown activity as one", () => {
    expect(reviewImpact(flagged("a", 4, 10))).toBe(40);
    expect(reviewImpact(flagged("b", 4, null))).toBe(4);
    expect(reviewImpact(flagged("c", 4, 0))).toBe(0);
  });
});

describe("reviewCandidates", () => {
  it("keeps flagged channels ordered by impact, then name", () => {
    const candidates = reviewCandidates([
      flagged("zeta", 2, 20),
      flagged("alpha", 4, 10),
      flagged("beta", 9, null),
      { ...flagged("calm", 50, 50), needsReview: false },
    ]);

    expect(candidates.map(({ name }) => name)).toEqual(["alpha", "zeta", "beta"]);
  });
});
