import type { DecidedDecisionExtraction, DecisionComposition } from "@reintersect/decisions";
import { describe, expect, it } from "vitest";
import { scoreDecisionComposition } from "#evals/decisions/composition/assertions";
import { DECISION_COMPOSITION_RULER_VERSION } from "#evals/decisions/versions";

const source = { messageId: "message-1", quote: null } as const;

const extraction = {
  schemaVersion: "1",
  outcome: "decided",
  members: [{ memberId: "member-1", displayName: "Fabia" }],
  decision: {
    id: "decision",
    statement: "Page when replication lag stays above two minutes and publish a reset runbook.",
    contributors: [{ memberId: "member-1", kind: "proposed" }],
    sources: [source],
    category: "architecture",
    impactDomains: ["operations"],
    evidenceIds: ["evidence-1", "evidence-2"],
    goalIds: ["goal-1"],
  },
  goals: [
    {
      id: "goal-1",
      statement: "Detect stale replicas before customers report incorrect data.",
      contributors: [{ memberId: "member-1", kind: "raised" }],
      sources: [source],
      successCriteria: null,
      successCriteriaSources: null,
    },
  ],
  entities: [],
  evidence: [
    {
      id: "evidence-1",
      kind: "metric",
      statement: "Replica latency reached 15 ms while the error budget remained 30 percent.",
      contributors: [{ memberId: "member-1", kind: "reported" }],
      sources: [source],
    },
    {
      id: "evidence-2",
      kind: "incident",
      statement: "A customer reported stale data before the on-call detected the replica failure.",
      contributors: [{ memberId: "member-1", kind: "reported" }],
      sources: [source],
    },
  ],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
  relatedMembers: [
    {
      memberId: "member-1",
      role: "contributor",
      sourceMessageIds: ["message-1"],
    },
  ],
} satisfies DecidedDecisionExtraction;

const composition = {
  schemaVersion: "1",
  title: "Page when replication lag stays above two minutes",
  summary: [
    {
      type: "text",
      text: "Paging fires when replication lag stays above two minutes, paired with a published reset runbook, detecting stale replicas before customers report incorrect data. ",
      evidence: [
        { type: "decision", id: "decision" },
        { type: "goal", id: "goal-1" },
      ],
    },
    { type: "member", memberId: "member-1" },
    {
      type: "text",
      text: " reported that a customer saw stale data before the on-call detected the replica failure, the gap this detection closes.",
      evidence: [{ type: "evidence", id: "evidence-2" }],
    },
  ],
  context: [
    {
      title: "Operational evidence",
      content: [
        { type: "member", memberId: "member-1" },
        {
          type: "text",
          text: " reported that replica latency reached 15 ms while the error budget remained 30 percent, establishing the quantitative threshold behind the response.",
          evidence: [{ type: "evidence", id: "evidence-1" }],
        },
      ],
    },
  ],
} satisfies DecisionComposition;

const failed = (evaluation: ReturnType<typeof scoreDecisionComposition>, code: string) =>
  evaluation.assertions.filter((item) => item.code === code && !item.passed);

describe("decision composition eval assertions", () => {
  it("passes aligned local claims and records the ruler identity", () => {
    const evaluation = scoreDecisionComposition(extraction, composition);

    expect(evaluation.rulerVersion).toBe(DECISION_COMPOSITION_RULER_VERSION);
    expect(evaluation.passed).toBe(evaluation.total);
    expect(evaluation.score).toBe(1);
    expect(evaluation.diagnostics.plainMemberNameInText).toBe(0);
    expect(evaluation.diagnostics.provenance).toEqual({
      memberSegments: 2,
      danglingMemberSegments: 0,
      sentencesWithMultipleMemberSegments: 0,
      longestCitedTextSegmentCharacters: 162,
      maxReferencesPerSegment: 2,
      maxSourceMessagesPerProvenanceMark: 1,
      multiReferenceSegments: 1,
    });
    expect(evaluation.diagnostics.quantitative).toEqual({
      claims: 4,
      contradicted: 0,
      inconclusive: 0,
      supported: 4,
    });
  });

  it("reports plain full member names without changing the score", () => {
    const namedExtraction = {
      ...extraction,
      members: [{ memberId: "member-1", displayName: "Fabia Becaus" }],
    };
    const evaluation = scoreDecisionComposition(namedExtraction, {
      ...composition,
      context: [
        {
          ...composition.context[0],
          content: [
            {
              type: "text",
              text: "Fabia Becaus's measurement established the threshold.",
              evidence: [{ type: "evidence", id: "evidence-1" }],
            },
          ],
        },
      ],
    });

    expect(evaluation.diagnostics.plainMemberNameInText).toBe(1);
    expect(evaluation.assertions).toHaveLength(evaluation.total);
    expect(evaluation.assertions.some((item) => item.label.includes("plain member name"))).toBe(
      false,
    );
  });

  it("rejects values swapped between units in a cited segment", () => {
    const evaluation = scoreDecisionComposition(extraction, {
      ...composition,
      context: [
        {
          ...composition.context[0],
          content: [
            { type: "member", memberId: "member-1" },
            {
              type: "text",
              text: " reported that replica latency reached 30 ms while the error budget remained 15 percent, establishing the quantitative threshold behind the response.",
              evidence: [{ type: "evidence", id: "evidence-1" }],
            },
          ],
        },
      ],
    });

    expect(failed(evaluation, "quantitative-contradiction")).toHaveLength(1);
    expect(evaluation.diagnostics.quantitative.contradicted).toBe(2);
  });

  it("rejects same-unit values swapped between cited nodes", () => {
    const sameUnitExtraction = {
      ...extraction,
      decision: { ...extraction.decision, evidenceIds: ["evidence-1", "evidence-2"], goalIds: [] },
      goals: [],
      evidence: [
        { ...extraction.evidence[0], statement: "Latency reached 15 ms." },
        { ...extraction.evidence[1], statement: "Throughput delay reached 30 ms." },
      ],
    };
    const evaluation = scoreDecisionComposition(sameUnitExtraction, {
      ...composition,
      summary: [
        {
          type: "text",
          text: "Latency reached 30 ms while throughput delay reached 15 ms. These measurements establish the operational conditions behind the response and preserve enough context for readers to understand why the team chose a concrete intervention instead of leaving the issue unresolved.",
          evidence: [
            { type: "evidence", id: "evidence-1" },
            { type: "evidence", id: "evidence-2" },
          ],
        },
      ],
      context: [],
    });

    expect(failed(evaluation, "quantitative-contradiction")).toHaveLength(1);
    expect(evaluation.diagnostics.quantitative.contradicted).toBe(2);
  });

  it("rejects decimal values swapped between cited nodes", () => {
    const decimalExtraction = {
      ...extraction,
      decision: { ...extraction.decision, evidenceIds: ["evidence-1", "evidence-2"], goalIds: [] },
      goals: [],
      evidence: [
        { ...extraction.evidence[0], statement: "Latency reached 1.5 percent." },
        { ...extraction.evidence[1], statement: "Error rate reached 2.5 percent." },
      ],
    };
    const evaluation = scoreDecisionComposition(decimalExtraction, {
      ...composition,
      summary: [
        {
          type: "text",
          text: "Latency reached 2.5 percent while error rate reached 1.5 percent. These measurements establish the operational conditions behind the response and preserve enough context for readers to understand why the team chose a concrete intervention instead of leaving the issue unresolved.",
          evidence: [
            { type: "evidence", id: "evidence-1" },
            { type: "evidence", id: "evidence-2" },
          ],
        },
      ],
      context: [],
    });

    expect(failed(evaluation, "quantitative-contradiction")).toHaveLength(1);
    expect(evaluation.diagnostics.quantitative.contradicted).toBe(2);
  });

  it("rejects changed calendar days and count ratios", () => {
    const datedExtraction = {
      ...extraction,
      decision: { ...extraction.decision, evidenceIds: ["evidence-1", "evidence-2"], goalIds: [] },
      goals: [],
      evidence: [
        {
          ...extraction.evidence[0],
          statement: "The launch is September 3, 2026 at 9:00 AM PDT.",
        },
        { ...extraction.evidence[1], statement: "Seven out of 42 returns failed validation." },
      ],
    };
    const evaluation = scoreDecisionComposition(datedExtraction, {
      ...composition,
      summary: [
        {
          type: "text",
          text: "The launch is September 4, 2026 at 9:00 AM PDT and eight out of 42 returns failed validation. These facts establish the operational conditions behind the response and preserve enough context for readers to understand why the team chose a concrete intervention instead of leaving the issue unresolved.",
          evidence: [
            { type: "evidence", id: "evidence-1" },
            { type: "evidence", id: "evidence-2" },
          ],
        },
      ],
      context: [],
    });

    expect(failed(evaluation, "quantitative-contradiction")).toHaveLength(1);
    expect(evaluation.diagnostics.quantitative.contradicted).toBe(2);
  });

  it("leaves clock changes to semantic evaluation", () => {
    const timedExtraction = {
      ...extraction,
      decision: {
        ...extraction.decision,
        statement: "Ship the launch announcement.",
        evidenceIds: ["evidence-1"],
        goalIds: [],
      },
      goals: [],
      evidence: [
        {
          ...extraction.evidence[0],
          statement: "The launch begins at 9:00 AM PDT.",
        },
      ],
    };
    const evaluation = scoreDecisionComposition(timedExtraction, {
      ...composition,
      title: "Ship the launch announcement",
      summary: [
        {
          type: "text",
          text: "The launch begins at 10:00 AM PDT, preserving enough operational detail for readers to understand the scheduled rollout and why the team chose to publish the announcement at that point.",
          evidence: [{ type: "evidence", id: "evidence-1" }],
        },
      ],
      context: [],
    });

    expect(failed(evaluation, "quantitative-contradiction")).toHaveLength(0);
    expect(evaluation.diagnostics.quantitative).toEqual({
      claims: 0,
      contradicted: 0,
      inconclusive: 0,
      supported: 0,
    });
  });

  it("leaves uncited quantitative prose inconclusive while enforcing required-node carriage", () => {
    const evaluation = scoreDecisionComposition(extraction, {
      ...composition,
      summary: composition.summary.map((segment) =>
        segment.type === "text"
          ? { ...segment, text: segment.text.replace("two minutes", "three minutes"), evidence: [] }
          : segment,
      ),
    });

    expect(failed(evaluation, "missing-required-node")).toHaveLength(2);
    expect(failed(evaluation, "node-referenced-but-not-expressed")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: "goal goal-1 is expressed where it is referenced" }),
        expect.objectContaining({
          label: "basis evidence evidence-2 is expressed where it is referenced",
        }),
      ]),
    );
    expect(failed(evaluation, "quantitative-contradiction")).toHaveLength(0);
    expect(evaluation.diagnostics.quantitative.inconclusive).toBe(1);
  });

  it("leaves an unrelated title number to semantic evaluation", () => {
    const evaluation = scoreDecisionComposition(extraction, {
      ...composition,
      title: "Delete customer records after 30 days",
    });

    expect(failed(evaluation, "node-referenced-but-not-expressed")).toContainEqual(
      expect.objectContaining({ label: "title expresses the governing decision" }),
    );
    expect(failed(evaluation, "quantitative-contradiction")).toHaveLength(0);
    expect(evaluation.diagnostics.quantitative.inconclusive).toBe(1);
  });

  it("does not require contributor attribution for a goal", () => {
    const evaluation = scoreDecisionComposition(
      {
        ...extraction,
        decision: { ...extraction.decision, evidenceIds: [], goalIds: ["goal-1"] },
        evidence: [],
      },
      {
        ...composition,
        summary: [
          {
            type: "text",
            text: "Detect stale replicas before customers report incorrect data. The goal keeps response ownership clear while preserving enough operational detail for future readers to understand why early detection matters and what successful monitoring should accomplish.",
            evidence: [{ type: "goal", id: "goal-1" }],
          },
        ],
        context: [],
      },
    );

    expect(
      evaluation.assertions.some(
        (item) => item.label === "goal goal-1 names a contributor where it is stated",
      ),
    ).toBe(false);
  });

  it("supports equivalent single-unit wording", () => {
    const weeklyExtraction = {
      ...extraction,
      decision: {
        ...extraction.decision,
        statement: "Hold the public waitlist for one week.",
        evidenceIds: [],
        goalIds: [],
      },
      goals: [],
      evidence: [],
    };
    const evaluate = (text: string) =>
      scoreDecisionComposition(weeklyExtraction, {
        ...composition,
        title: "Public waitlist remains closed",
        summary: [
          {
            type: "text",
            text,
            evidence: [{ type: "decision", id: "decision" }],
          },
        ],
        context: [],
      });

    expect(
      evaluate("The public waitlist remains closed for 1 week.").diagnostics.quantitative,
    ).toEqual({ claims: 1, contradicted: 0, inconclusive: 0, supported: 1 });
    expect(
      evaluate("The public waitlist remains closed for a week.").diagnostics.quantitative,
    ).toEqual({ claims: 1, contradicted: 0, inconclusive: 0, supported: 1 });
    expect(
      evaluate("The public waitlist remains closed for a full week.").diagnostics.quantitative,
    ).toEqual({ claims: 1, contradicted: 0, inconclusive: 0, supported: 1 });
  });

  it("supports a calendar date without repeating its year", () => {
    const datedExtraction = {
      ...extraction,
      decision: {
        ...extraction.decision,
        statement: "Open the desktop beta on September 3, 2026.",
        evidenceIds: [],
        goalIds: [],
      },
      goals: [],
      evidence: [],
    };
    const evaluation = scoreDecisionComposition(datedExtraction, {
      ...composition,
      title: "Open the desktop beta",
      summary: [
        {
          type: "text",
          text: "The desktop beta opens on September 3.",
          evidence: [{ type: "decision", id: "decision" }],
        },
      ],
      context: [],
    });

    expect(failed(evaluation, "quantitative-contradiction")).toHaveLength(0);
    expect(evaluation.diagnostics.quantitative).toEqual({
      claims: 1,
      contradicted: 0,
      inconclusive: 0,
      supported: 1,
    });
  });

  it("rejects a changed rate denominator", () => {
    const rateExtraction = {
      ...extraction,
      evidence: [
        {
          ...extraction.evidence[0],
          statement: "The median member receives 34 notifications per week.",
        },
      ],
    };
    const evaluation = scoreDecisionComposition(rateExtraction, {
      ...composition,
      title: "Change notification delivery",
      summary: [
        {
          type: "text",
          text: "The median member receives 34 notifications per month.",
          evidence: [{ type: "evidence", id: "evidence-1" }],
        },
      ],
      context: [],
    });

    expect(failed(evaluation, "quantitative-contradiction")).toHaveLength(1);
    expect(evaluation.diagnostics.quantitative.contradicted).toBe(1);
  });

  it("does not treat a value grounded under another reference as cited support", () => {
    const competingExtraction = {
      ...extraction,
      evidence: [
        { ...extraction.evidence[0], statement: "The error rate reached 15%." },
        { ...extraction.evidence[1], statement: "The error rate reached 20%." },
      ],
    };
    const evaluation = scoreDecisionComposition(competingExtraction, {
      ...composition,
      title: "Respond to the error rate",
      summary: [
        {
          type: "text",
          text: "The error rate reached 20%.",
          evidence: [{ type: "evidence", id: "evidence-1" }],
        },
      ],
      context: [],
    });

    expect(failed(evaluation, "quantitative-contradiction")).toHaveLength(0);
    expect(evaluation.diagnostics.quantitative).toEqual({
      claims: 1,
      contradicted: 0,
      inconclusive: 1,
      supported: 0,
    });
  });

  it("leaves grounded lexical paraphrases to semantic evaluation", () => {
    const notificationExtraction = {
      ...extraction,
      decision: {
        ...extraction.decision,
        statement: "Adopt the tested notification defaults.",
        evidenceIds: ["evidence-1"],
        goalIds: [],
      },
      goals: [],
      evidence: [
        {
          ...extraction.evidence[0],
          statement:
            "Activity targeting increased opens 17%, but unique readers fell 37% and post volume fell 11%.",
        },
      ],
    };
    const evaluation = scoreDecisionComposition(notificationExtraction, {
      ...composition,
      title: "Notification defaults follow the tested split",
      summary: [
        {
          type: "text",
          text: "Activity targeting raised opens 17% at the cost of 37% fewer unique readers and 11% less posting.",
          evidence: [{ type: "evidence", id: "evidence-1" }],
        },
      ],
      context: [],
    });

    expect(failed(evaluation, "quantitative-contradiction")).toHaveLength(0);
    expect(evaluation.diagnostics.quantitative).toEqual({
      claims: 3,
      contradicted: 0,
      inconclusive: 1,
      supported: 2,
    });
  });

  it("does not require every source quantity to be repeated", () => {
    const evaluation = scoreDecisionComposition(extraction, {
      ...composition,
      context: [],
    });

    expect(failed(evaluation, "quantitative-contradiction")).toHaveLength(0);
    expect(evaluation.diagnostics.quantitative.contradicted).toBe(0);
  });

  it("reports invalid member attribution as critical", () => {
    const evaluation = scoreDecisionComposition(extraction, {
      ...composition,
      summary: [{ type: "member", memberId: "member-9" }, ...composition.summary],
    });

    expect(failed(evaluation, "attribution-error")).toContainEqual(
      expect.objectContaining({
        label: "summary names member-9, who contributed to the decision",
        severity: "critical",
      }),
    );
  });

  it("does not require ordinary evidence attribution", () => {
    const evaluation = scoreDecisionComposition(extraction, {
      ...composition,
      summary: composition.summary.filter((segment) => segment.type === "text"),
      context: composition.context.map((section) => ({
        ...section,
        content: section.content.filter((segment) => segment.type === "text"),
      })),
    });

    expect(failed(evaluation, "attribution-error")).toHaveLength(0);
  });

  it("scores summary density, minutes style, sentence case, alternatives, and section density", () => {
    const evaluation = scoreDecisionComposition(extraction, {
      ...composition,
      summary: [
        {
          type: "text",
          text: "The team agreed to page.",
          evidence: [{ type: "decision", id: "decision" }],
        },
      ],
      context: [
        {
          title: "Rejected Options",
          content: [{ type: "text", text: "Too thin.", evidence: [] }],
        },
      ],
    });

    expect(failed(evaluation, "minutes-style-summary")).toHaveLength(1);
    expect(failed(evaluation, "alternative-duplication")).toHaveLength(1);
    expect(failed(evaluation, "schema-or-format")).toHaveLength(3);
  });

  it("scores em dashes as a prose failure", () => {
    const evaluation = scoreDecisionComposition(extraction, {
      ...composition,
      title: "Page on replica lag — publish a reset runbook",
    });

    expect(failed(evaluation, "schema-or-format")).toContainEqual(
      expect.objectContaining({ label: "record avoids em dashes" }),
    );
  });

  it("distinguishes negative evidence values from positive composition values", () => {
    const negativeExtraction = {
      ...extraction,
      decision: { ...extraction.decision, evidenceIds: ["evidence-1"], goalIds: [] },
      goals: [],
      evidence: [
        {
          ...extraction.evidence[0],
          statement: "Latency changed by -5 ms.",
        },
      ],
    };
    const evaluation = scoreDecisionComposition(negativeExtraction, {
      ...composition,
      summary: [
        {
          type: "text",
          text: "Latency changed by 5 ms. This quantified result explains the operational impact and keeps the evidence visible for readers reviewing the decision, its rationale, and the threshold that motivated a concrete response from the team.",
          evidence: [{ type: "evidence", id: "evidence-1" }],
        },
      ],
      context: [],
    });

    expect(failed(evaluation, "quantitative-contradiction")).toHaveLength(1);
    expect(evaluation.diagnostics.quantitative.contradicted).toBe(1);
  });
});
