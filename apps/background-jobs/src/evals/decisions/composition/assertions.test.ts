import type { DecidedDecisionExtraction, DecisionComposition } from "@reintersect/decisions";
import { describe, expect, it } from "vitest";
import { scoreDecisionComposition } from "#evals/decisions/composition/assertions";

const source = { messageId: "message-1", quote: null } as const;

const extraction = {
  schemaVersion: "1",
  outcome: "decided",
  members: [{ memberId: "member-1", displayName: "Fabia" }],
  decision: {
    id: "decision",
    statement: "Page when replication lag stays high.",
    contributors: [{ memberId: "member-1", kind: "proposed" }],
    sources: [source],
    category: "architecture",
    impactDomains: ["operations"],
    evidenceIds: ["evidence-1", "evidence-2"],
    goalIds: [],
  },
  goals: [],
  entities: [],
  evidence: [
    {
      id: "evidence-1",
      kind: "incident",
      statement: "From 14:10 to 14:55 UTC, sync updates stopped for 45 minutes.",
      contributors: [{ memberId: "member-1", kind: "reported" }],
      sources: [source],
    },
    {
      id: "evidence-2",
      kind: "requirement",
      statement: "Detection must work when deploy steps change.",
      contributors: [{ memberId: "member-1", kind: "raised" }],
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
  title: "Page on sustained replication lag",
  summary: [{ type: "text", text: "Sync updates stopped for 45 minutes.", evidence: [] }],
  context: [
    {
      title: "Missed detection",
      content: [
        { type: "member", memberId: "member-1" },
        {
          type: "text",
          text: " reported that sync updates stopped from 14:10 to 14:55 UTC. Detection must continue working when deploy steps change.",
          evidence: [],
        },
      ],
    },
  ],
} satisfies DecisionComposition;

const numberlessExtraction = {
  ...extraction,
  decision: { ...extraction.decision, evidenceIds: ["evidence-2"], goalIds: ["goal-1"] },
  goals: [
    {
      id: "goal-1",
      statement: "Keep replication lag visible to the on-call rotation.",
      contributors: [{ memberId: "member-1", kind: "raised" }],
      sources: [source],
      successCriteria: null,
      successCriteriaSources: null,
    },
  ],
  evidence: [
    {
      id: "evidence-2",
      kind: "requirement",
      statement: "Detection must work when deploy steps change.",
      contributors: [{ memberId: "member-1", kind: "raised" }],
      sources: [source],
    },
  ],
} satisfies DecidedDecisionExtraction;

describe("decision composition eval assertions", () => {
  it("passes preserved numbers, named contributors, and substantive context", () => {
    const evaluation = scoreDecisionComposition(extraction, composition);

    expect(evaluation.passed).toBe(evaluation.total);
    expect(evaluation.score).toBe(1);
  });

  it("fails every omitted contribution when the composition drops all context", () => {
    const evaluation = scoreDecisionComposition(numberlessExtraction, {
      ...composition,
      summary: [{ type: "text", text: "The team agreed to keep shipping.", evidence: [] }],
      context: [],
    });

    expect(evaluation.score).not.toBe(1);
    expect(evaluation.total).toBeGreaterThan(0);
    expect(evaluation.passed).toBe(0);
    expect(evaluation.assertions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: "goal goal-1 is carried into the composition",
          passed: false,
        }),
        expect.objectContaining({
          label: "goal goal-1 names a contributor where it is stated",
          passed: false,
        }),
        expect.objectContaining({
          label: "basis evidence evidence-2 is carried into the composition",
          passed: false,
        }),
        expect.objectContaining({
          label: "basis evidence evidence-2 names a contributor where it is stated",
          passed: false,
        }),
      ]),
    );
  });

  it("credits content the composition carries in its summary instead of a context section", () => {
    const evaluation = scoreDecisionComposition(extraction, {
      ...composition,
      summary: [
        { type: "member", memberId: "member-1" },
        {
          type: "text",
          text: " reported that sync updates stopped for 45 minutes, from 14:10 to 14:55 UTC. Detection must continue working when deploy steps change.",
          evidence: [],
        },
      ],
      context: [],
    });

    expect(evaluation.passed).toBe(evaluation.total);
    expect(evaluation.score).toBe(1);
  });

  it("requires neither an alternative nor unreferenced evidence in the prose", () => {
    const evaluation = scoreDecisionComposition(
      {
        ...extraction,
        evidence: [
          ...extraction.evidence,
          {
            id: "evidence-3",
            kind: "observation",
            statement: "Staging trails production by a wide margin most afternoons.",
            contributors: [{ memberId: "member-1", kind: "reported" }],
            sources: [{ messageId: "message-1", quote: null }],
          },
        ],
        options: [
          {
            id: "option-1",
            statement: "Poll the replica from an external prober instead.",
            disposition: "rejected",
            contributors: [{ memberId: "member-1", kind: "proposed" }],
            sources: [{ messageId: "message-1", quote: null }],
            dispositionReason: "An external prober cannot see per-table lag.",
            dispositionSources: [{ messageId: "message-1", quote: null }],
            reasonEvidenceIds: [],
          },
        ],
      },
      composition,
    );

    expect(evaluation.passed).toBe(evaluation.total);
    expect(evaluation.score).toBe(1);
  });

  it("counts a member who contributed nothing as a critical failure", () => {
    const evaluation = scoreDecisionComposition(extraction, {
      ...composition,
      context: [
        {
          title: "Missed detection",
          content: [
            { type: "member", memberId: "member-9" },
            {
              type: "text",
              text: " reported that sync updates stopped from 14:10 to 14:55 UTC. Detection must continue working when deploy steps change.",
              evidence: [],
            },
          ],
        },
      ],
    });

    expect(evaluation.critical).toBe(1);
    expect(evaluation.assertions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: "Missed detection names member-9, who contributed to the decision",
          passed: false,
          severity: "critical",
        }),
      ]),
    );
  });

  it("separates a dropped contribution from an unnamed contributor by severity", () => {
    const evaluation = scoreDecisionComposition(numberlessExtraction, {
      ...composition,
      summary: [{ type: "text", text: "The team agreed to keep shipping.", evidence: [] }],
      context: [],
    });

    expect(evaluation.critical).toBe(0);
    expect(evaluation.minor).toBe(2);
    expect(evaluation.prose).toBe(2);
  });

  it("scores an unverifiable composition zero rather than perfect", () => {
    const evaluation = scoreDecisionComposition(
      {
        ...numberlessExtraction,
        decision: { ...numberlessExtraction.decision, evidenceIds: [], goalIds: [] },
        goals: [],
        evidence: [],
      },
      { ...composition, context: [] },
    );

    expect(evaluation.total).toBe(0);
    expect(evaluation.score).toBe(0);
  });

  it("reports missing numbers, contributors, and thin sections", () => {
    const evaluation = scoreDecisionComposition(extraction, {
      ...composition,
      summary: [{ type: "text", text: "Sync updates stopped.", evidence: [] }],
      context: [
        {
          title: "Missed detection",
          content: [{ type: "text", text: "Sync updates stopped for 45 minutes.", evidence: [] }],
        },
      ],
    });

    expect(evaluation.assertions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: "basis evidence evidence-1 preserves number: 14",
          passed: false,
        }),
        expect.objectContaining({
          label: "basis evidence evidence-1 names a contributor where it is stated",
          passed: false,
        }),
        expect.objectContaining({
          label: "Missed detection contains at least two sentences",
          passed: false,
        }),
        expect.objectContaining({
          label: "Missed detection contains at least 15 words",
          passed: false,
        }),
      ]),
    );
  });

  it("distinguishes negative evidence values from positive composition values", () => {
    const evaluation = scoreDecisionComposition(
      {
        ...extraction,
        decision: { ...extraction.decision, evidenceIds: ["evidence-1"] },
        evidence: [
          {
            ...extraction.evidence[0],
            statement: "Latency changed by -5 ms.",
          },
        ],
      },
      {
        ...composition,
        summary: [{ type: "text", text: "Latency changed by 5 ms.", evidence: [] }],
        context: [],
      },
    );

    expect(evaluation.assertions).toContainEqual({
      label: "basis evidence evidence-1 preserves number: -5",
      passed: false,
      severity: "critical",
    });
  });
});
