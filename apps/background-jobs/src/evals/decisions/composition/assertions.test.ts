import type { DecidedDecisionExtraction, DecisionComposition } from "@reintersect/decisions";
import { Array as EffectArray } from "effect";
import { describe, expect, it } from "vitest";
import {
  quantitativeClaims,
  quantitativeFacts,
} from "#evals/decisions/composition/assertionSupport";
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
    { type: "member", memberId: "member-1" },
    {
      type: "text",
      text: " proposed paging when replication lag stays above two minutes and publishing a reset runbook. This detects stale replicas before customers report incorrect data after a customer reported stale data before the on-call detected the replica failure.",
      evidence: [
        { type: "decision", id: "decision" },
        { type: "goal", id: "goal-1" },
        { type: "evidence", id: "evidence-2" },
      ],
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

    expect(failed(evaluation, "unsupported-number")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: "Operational evidence supports quantitative claim: 30 ms",
        }),
        expect.objectContaining({
          label: "Operational evidence supports quantitative claim: 15 %",
        }),
        expect.objectContaining({
          label: "basis evidence evidence-1 preserves quantitative claim: 15 ms",
        }),
        expect.objectContaining({
          label: "basis evidence evidence-1 preserves quantitative claim: 30 %",
        }),
      ]),
    );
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

    expect(failed(evaluation, "unsupported-number")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: "summary supports quantitative claim: 30 ms" }),
        expect.objectContaining({ label: "summary supports quantitative claim: 15 ms" }),
        expect.objectContaining({
          label: "basis evidence evidence-1 preserves quantitative claim: 15 ms",
        }),
        expect.objectContaining({
          label: "basis evidence evidence-2 preserves quantitative claim: 30 ms",
        }),
      ]),
    );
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

    expect(
      Array.from(quantitativeFacts("Latency reached 2.7 percent."), (fact) => fact.claim),
    ).toEqual(["2.7 %"]);
    expect(failed(evaluation, "unsupported-number")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: "summary supports quantitative claim: 2.5 %" }),
        expect.objectContaining({ label: "summary supports quantitative claim: 1.5 %" }),
        expect.objectContaining({
          label: "basis evidence evidence-1 preserves quantitative claim: 1.5 %",
        }),
        expect.objectContaining({
          label: "basis evidence evidence-2 preserves quantitative claim: 2.5 %",
        }),
      ]),
    );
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
        { ...extraction.evidence[1], statement: "Seven of 42 returns failed validation." },
      ],
    };
    const evaluation = scoreDecisionComposition(datedExtraction, {
      ...composition,
      summary: [
        {
          type: "text",
          text: "The launch is September 4, 2026 at 9:00 AM PDT and eight of 42 returns failed validation. These facts establish the operational conditions behind the response and preserve enough context for readers to understand why the team chose a concrete intervention instead of leaving the issue unresolved.",
          evidence: [
            { type: "evidence", id: "evidence-1" },
            { type: "evidence", id: "evidence-2" },
          ],
        },
      ],
      context: [],
    });

    expect(EffectArray.fromIterable(quantitativeClaims("2026-08-03"))).toEqual(["20260803 date"]);
    expect(failed(evaluation, "unsupported-number")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: "summary supports quantitative claim: 4" }),
        expect.objectContaining({ label: "summary supports quantitative claim: 8" }),
        expect.objectContaining({
          label: "basis evidence evidence-1 preserves quantitative claim: 3",
        }),
        expect.objectContaining({
          label: "basis evidence evidence-2 preserves quantitative claim: 7",
        }),
      ]),
    );
  });

  it("does not let uncited prose satisfy required-node carriage", () => {
    const evaluation = scoreDecisionComposition(extraction, {
      ...composition,
      summary: composition.summary.map((segment) =>
        segment.type === "text" ? { ...segment, evidence: [] } : segment,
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
    expect(failed(evaluation, "unsupported-number")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: "summary supports quantitative claim: 2 minute" }),
      ]),
    );
  });

  it("rejects an unrelated title and unsupported title numbers", () => {
    const evaluation = scoreDecisionComposition(extraction, {
      ...composition,
      title: "Delete customer records after 30 days",
    });

    expect(failed(evaluation, "node-referenced-but-not-expressed")).toContainEqual(
      expect.objectContaining({ label: "title expresses the governing decision" }),
    );
    expect(failed(evaluation, "unsupported-number")).toContainEqual(
      expect.objectContaining({ label: "title supports quantitative claim: 30 day" }),
    );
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

  it("ignores bare small integers but keeps contextual small values", () => {
    expect(
      EffectArray.fromIterable(quantitativeClaims("Option 1 retries 2 times in 3 minutes.")),
    ).toEqual(expect.arrayContaining(["1", "2 time", "3 minute"]));
    expect(
      EffectArray.fromIterable(quantitativeClaims("There are 4 ordinary observations.")),
    ).toEqual([]);
    expect(EffectArray.fromIterable(quantitativeClaims("one full week"))).toEqual(["1 week"]);
    expect(EffectArray.fromIterable(quantitativeClaims("a single customer"))).toEqual([
      "1 customer",
    ]);
    expect(EffectArray.fromIterable(quantitativeClaims("from 8 to 12 minutes at 06:10"))).toEqual(
      expect.arrayContaining(["8 minute", "12 minute", "6 clock", "10 clock"]),
    );
    expect(EffectArray.fromIterable(quantitativeClaims("between 8 and 12 minutes"))).toEqual(
      expect.arrayContaining(["8 minute", "12 minute"]),
    );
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

    expect(failed(evaluation, "unsupported-number")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: "summary supports quantitative claim: 5 ms" }),
        expect.objectContaining({
          label: "basis evidence evidence-1 preserves quantitative claim: -5 ms",
        }),
      ]),
    );
  });
});
