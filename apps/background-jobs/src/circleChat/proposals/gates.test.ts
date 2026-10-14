import type { ProposalAnswer } from "./prompt.ts";
import { describe, expect, it } from "@effect/vitest";
import { reviewProposals } from "./gates.ts";

const ALIASES = new Map([
  ["C1", "post-1"],
  ["C2", "post-2"],
  ["C3", "post-3"],
  ["C4", "post-4"],
]);

const proposal = (
  label: string,
  examples: ReadonlyArray<string> = ["C1", "C2", "C3"],
): ProposalAnswer["proposals"][number] => ({ label, phase: "doing", examples });

const review = (proposals: ProposalAnswer["proposals"], slots = 3) =>
  reviewProposals({
    answer: { proposals },
    aliases: ALIASES,
    takenLabels: ["Discussing", "In review"],
    slots,
  });

describe("reviewProposals", () => {
  it("accepts a status with a short label, a phase and three known examples", () => {
    expect(review([proposal("Needs design", ["C1", "C2", "C4"])])).toEqual({
      accepted: [
        { label: "Needs design", phase: "doing", examplePostIds: ["post-1", "post-2", "post-4"] },
      ],
      problems: [],
    });
  });

  it("caps proposals at the open slots", () => {
    const { accepted, problems } = review(
      [proposal("Needs design"), proposal("Blocked"), proposal("Shipping")],
      2,
    );

    expect(accepted.map(({ label }) => label)).toEqual(["Needs design", "Blocked"]);
    expect(problems).toEqual(["Proposal 3 is more than the 2 allowed"]);
  });

  it("rejects long labels, taken labels and duplicates, case-insensitively", () => {
    const { accepted, problems } = review([
      proposal("Waiting for the legal team to sign off"),
      proposal("in review"),
      proposal("Blocked"),
      proposal("BLOCKED"),
    ]);

    expect(accepted.map(({ label }) => label)).toEqual(["Blocked"]);
    expect(problems).toEqual([
      "Proposal 1 has a label longer than 24 characters",
      "Proposal 2 reuses a label the circle already has",
      "Proposal 4 reuses a label the circle already has",
    ]);
  });

  it("needs at least three known, distinct example conversations", () => {
    const { accepted, problems } = review([
      proposal("Needs design", ["C1", "C1", "C2"]),
      proposal("Blocked", ["C1", "C2", "C9"]),
    ]);

    expect(accepted).toEqual([]);
    expect(problems).toEqual([
      "Proposal 1 needs at least 3 example conversations",
      "Proposal 2 lists unknown conversations C9",
    ]);
  });

  it("accepts nothing when there are no open slots", () => {
    expect(review([proposal("Needs design")], 0).accepted).toEqual([]);
  });
});
