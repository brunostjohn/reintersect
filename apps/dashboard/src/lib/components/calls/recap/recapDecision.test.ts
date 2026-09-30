import { describe, expect, it } from "vitest";
import { recapDecisionRow } from "./recapDecision";

const ENDED_AT = Date.UTC(2026, 8, 29, 15, 0);

const CONVERSATION = "/circles/core/conversation/post-1";

const decision = (createdAt: number) => ({
  id: "decision-1",
  titleText: "Launch the importer on Thursday",
  createdAt,
});

describe("recapDecisionRow", () => {
  it("offers to make a decision when the conversation has none", () => {
    expect(
      recapDecisionRow({
        decision: null,
        endedAt: ENDED_AT,
        pending: false,
        conversationHref: CONVERSATION,
      }),
    ).toEqual({ state: "make", pending: false });
  });

  it("links to a decision written after the call ended", () => {
    expect(
      recapDecisionRow({
        decision: decision(ENDED_AT + 60_000),
        endedAt: ENDED_AT,
        pending: false,
        conversationHref: CONVERSATION,
      }),
    ).toEqual({
      state: "open",
      title: "Launch the importer on Thursday",
      href: `${CONVERSATION}#decision-decision-1`,
    });
  });

  it("offers an update when the latest revision is older than the call", () => {
    expect(
      recapDecisionRow({
        decision: decision(ENDED_AT - 60_000),
        endedAt: ENDED_AT,
        pending: true,
        conversationHref: CONVERSATION,
      }),
    ).toEqual({
      state: "update",
      pending: true,
      title: "Launch the importer on Thursday",
      href: `${CONVERSATION}#decision-decision-1`,
    });
  });

  it("links without an update while the call has no end time", () => {
    expect(
      recapDecisionRow({
        decision: decision(ENDED_AT - 60_000),
        endedAt: null,
        pending: false,
        conversationHref: CONVERSATION,
      }).state,
    ).toBe("open");
  });
});
