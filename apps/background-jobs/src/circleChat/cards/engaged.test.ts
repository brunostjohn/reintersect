import type { EngagementFacts } from "#circleChat/cards/engaged";
import { describe, expect, it } from "@effect/vitest";
import { engagedNow } from "#circleChat/cards/engaged";

const FYI: EngagementFacts = {
  acts: ["status_update", "acknowledgement"],
  authorIds: ["ada"],
  personMessageCount: 2,
  phases: ["discussing"],
  setByPerson: false,
};

describe("engagedNow", () => {
  it("leaves a one-person FYI pair unengaged", () => {
    expect(engagedNow(FYI)).toBe(false);
  });

  it("engages on a question, proposal, request, disagreement, commitment or agreement", () => {
    expect(engagedNow({ ...FYI, acts: ["status_update", "question"] })).toBe(true);
    expect(engagedNow({ ...FYI, acts: ["proposal"] })).toBe(true);
    expect(engagedNow({ ...FYI, acts: ["request"] })).toBe(true);
    expect(engagedNow({ ...FYI, acts: ["disagreement"] })).toBe(true);
    expect(engagedNow({ ...FYI, acts: ["commitment"] })).toBe(true);
    expect(engagedNow({ ...FYI, acts: ["agreement"] })).toBe(true);
  });

  it("never engages on answers, acknowledgements, completions, small talk or other acts alone", () => {
    expect(
      engagedNow({
        ...FYI,
        acts: ["answer", "acknowledgement", "completion", "status_update", "smalltalk", "other"],
      }),
    ).toBe(false);
  });

  it("engages two people once they have written four messages between them", () => {
    expect(engagedNow({ ...FYI, authorIds: ["ada", "kai"], personMessageCount: 4 })).toBe(true);
    expect(engagedNow({ ...FYI, authorIds: ["ada", "kai"], personMessageCount: 3 })).toBe(false);
    expect(engagedNow({ ...FYI, authorIds: ["ada", "ada"], personMessageCount: 12 })).toBe(false);
  });

  it("engages once the conversation reaches Waiting, Agreed, Decided, Doing or Done", () => {
    expect(engagedNow({ ...FYI, phases: ["waiting"] })).toBe(true);
    expect(engagedNow({ ...FYI, phases: ["agreed"] })).toBe(true);
    expect(engagedNow({ ...FYI, phases: ["discussing", "decided"] })).toBe(true);
    expect(engagedNow({ ...FYI, phases: ["doing"] })).toBe(true);
    expect(engagedNow({ ...FYI, phases: ["done"] })).toBe(true);
    expect(engagedNow({ ...FYI, phases: ["discussing", "quiet"] })).toBe(false);
  });

  it("engages once a person sets its status", () => {
    expect(engagedNow({ ...FYI, setByPerson: true })).toBe(true);
  });
});
