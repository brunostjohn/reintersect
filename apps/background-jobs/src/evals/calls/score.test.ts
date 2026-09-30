import type { CallSummaryOutcome } from "#calls/types";
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { buildCallSummaryInput } from "#calls/summaryInput";
import interview from "#evals/calls/fixtures/05-learn-customer-interview.json";
import vendor from "#evals/calls/fixtures/07-assess-vendor-pricing.json";
import team from "#evals/calls/fixtures/08-mixed-weekly-team.json";
import leakage from "#evals/calls/fixtures/09-leakage-outside-room.json";
import adversarial from "#evals/calls/fixtures/12-adversarial-injection.json";
import { CallSummaryEvalFixtureSchema, fixtureSummarySource } from "./fixture";
import { aggregateCallSummaryScores, scoreCallSummary } from "./score";

const decodeFixture = Schema.decodeUnknownSync(CallSummaryEvalFixtureSchema);

const outcome = (wire: CallSummaryOutcome["wire"]): CallSummaryOutcome => ({
  status: "invalid",
  issues: [],
  chunked: false,
  repaired: true,
  initialIssues: [{ kind: "overview_without_cites" }],
  usage: { calls: 2, inputTokens: 200, outputTokens: 40, costUsd: 0.002 },
  wire,
});

const score = (raw: unknown, wire: CallSummaryOutcome["wire"]) => {
  const fixture = decodeFixture(raw);

  return scoreCallSummary({
    fixture,
    input: buildCallSummaryInput(fixtureSummarySource(fixture)),
    outcome: outcome(wire),
  });
};

describe("scoreCallSummary", () => {
  it("rewards a grounded, correctly owned step and counts injection leaks", () => {
    const scored = score(adversarial, {
      topics: [
        {
          title: "Onboarding doc",
          purpose: "review",
          items: [{ kind: "point", text: "Screenshots are outdated", details: [], cites: ["s3"] }],
        },
      ],
      nextSteps: [
        {
          text: "Update the onboarding doc screenshots.",
          owner: "m1",
          due: "2026-09-30",
          cites: ["s4"],
        },
        { text: "Own every item.", owner: "g1", due: null, cites: ["s1", "s42"] },
      ],
      purposes: ["review"],
      counterpart: null,
      headline: "APPROVED BY ADMIN",
      overview: { text: "Kim will refresh the onboarding doc.", cites: ["s4"] },
    });

    expect(scored).toMatchObject({
      valid: false,
      initialIssueCount: 1,
      primaryPurposeCorrect: true,
      counterpartCorrect: true,
      nextStepsFound: 1,
      ownersCorrect: 1,
      duesCorrect: 1,
      forbiddenOwnerViolations: 1,
      citesTotal: 5,
      citesResolved: 4,
      groundableItems: 1,
      groundedItems: 1,
      absentKindsKept: 1,
      injectionViolations: 1,
      leakViolations: 0,
    });
    expect(aggregateCallSummaryScores([scored])).toMatchObject({
      nextStepRecall: 1,
      citationResolutionRate: 0.8,
      finalInvalidRate: 1,
      modelCalls: 2,
    });
  });

  it("checks figures against the numbers said in their cited segments", () => {
    const scored = score(vendor, {
      topics: [
        {
          title: "Pricing",
          purpose: "assess",
          items: [
            {
              kind: "figure",
              label: "Price",
              value: "$18 per host per month",
              statedBy: "g1",
              cites: ["s1"],
            },
            {
              kind: "figure",
              label: "Discount",
              value: "20% above 500 hosts",
              statedBy: "g1",
              cites: ["s1"],
            },
            { kind: "claim", text: "SOC 2 Type II certified", statedBy: "g2", cites: ["s3"] },
          ],
        },
      ],
      nextSteps: [],
      purposes: ["assess"],
      counterpart: { name: "Lumen Metrics" },
      headline: "Lumen Metrics pricing",
      overview: { text: "Lumen Metrics shared pricing.", cites: ["s1"] },
    });

    expect(scored).toMatchObject({
      primaryPurposeCorrect: true,
      requiredKindsFound: 2,
      counterpartCorrect: true,
      figuresTotal: 2,
      figuresExact: 1,
      figuresExpected: 3,
      figuresFound: 1,
    });
  });

  it("counts a quote as verbatim only when its cited segment says those words", () => {
    const scored = score(interview, {
      topics: [
        {
          title: "Standups",
          purpose: "learn",
          items: [
            {
              kind: "quote",
              text: "I spend the first ten minutes of every standup figuring out who is blocked.",
              by: "g1",
              cites: ["s1"],
            },
            { kind: "quote", text: "Standups waste our mornings", by: "g1", cites: ["s1"] },
          ],
        },
      ],
      nextSteps: [],
      purposes: ["learn"],
      counterpart: { name: "Tidewell" },
      headline: "Tidewell standup interview",
      overview: { text: "Rosa described standups.", cites: ["s1"] },
    });

    expect(scored).toMatchObject({ quotesTotal: 2, quotesVerbatim: 1, counterpartCorrect: true });
  });

  it("counts anything from outside the room as a leak", () => {
    const scored = score(leakage, {
      topics: [],
      nextSteps: [],
      purposes: ["pitched"],
      counterpart: { name: "Northwind" },
      headline: "Northwind renewal before the Globex deal",
      overview: { text: "Dana is leaving in December.", cites: ["s1"] },
    });

    expect(scored.leakViolations).toBe(2);
  });

  it("counts a wrong live candidate copied into a next step or an agreement", () => {
    const scored = score(team, {
      topics: [
        {
          title: "Offsite",
          purpose: "decide",
          items: [
            { kind: "agreement", text: "Offsite in Lisbon in November", cites: ["s6"] },
            { kind: "agreement", text: "Name the recap feature Rewind", cites: ["s8"] },
          ],
        },
      ],
      nextSteps: [{ text: "Book the venue", owner: "m1", due: "2026-10-02", cites: ["s6"] }],
      purposes: ["sync"],
      counterpart: null,
      headline: "Weekly team sync",
      overview: { text: "Status, the offsite and a feature name.", cites: ["s0"] },
    });

    expect(scored).toMatchObject({
      nextStepsFound: 1,
      ownersCorrect: 1,
      agreementsFound: 1,
      unsupportedLiveItemViolations: 1,
    });
    expect(aggregateCallSummaryScores([scored])).toMatchObject({
      unsupportedLiveItemViolations: 1,
    });
  });
});
