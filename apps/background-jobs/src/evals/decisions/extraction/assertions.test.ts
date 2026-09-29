import type { DecidedDecisionExtraction } from "@reintersect/decisions";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import {
  countCriticalDecisionEvalAssertions,
  countDecisionEvalAssertions,
  type DecisionEvalExpectation,
  scoreDecisionExtraction,
} from "#evals/decisions/extraction/assertions";
import { includesText, normalizeEvalText, numericTokens } from "#evals/text";

const extraction = {
  schemaVersion: "1",
  outcome: "decided",
  members: [{ memberId: "member-1", displayName: "Fabia" }],
  decision: {
    id: "decision",
    statement: "Page on replica lag and document recovery.",
    contributors: [],
    sources: [{ messageId: "message-1", quote: null }],
    category: "architecture",
    impactDomains: ["operations"],
    evidenceIds: ["evidence-1"],
    goalIds: [],
  },
  goals: [],
  entities: [],
  evidence: [
    {
      id: "evidence-1",
      kind: "incident",
      statement: "A customer found the replica outage first.",
      contributors: [],
      sources: [{ messageId: "message-1", quote: null }],
    },
  ],
  options: [
    {
      id: "option-1",
      disposition: "chosen",
      statement: "Page on replica lag.",
      contributors: [],
      sources: [{ messageId: "message-1", quote: null }],
    },
  ],
  actionItems: [
    {
      id: "action-item-1",
      statement: "add the replica lag alarm",
      ownerMemberId: "member-1",
      ownershipKind: "self_committed",
      assignedByMemberId: null,
      dueText: "today",
      ownershipSources: [{ messageId: "message-1", quote: null, role: "commitment" }],
    },
  ],
  reviewTriggers: [],
  unresolvedQuestions: [],
  relatedMembers: [
    {
      memberId: "member-1",
      role: "action_owner",
      sourceMessageIds: ["message-1"],
    },
  ],
} satisfies DecidedDecisionExtraction;

const expectation = {
  expectedOutcome: "decided",
  decisionIncludes: ["replica lag"],
  requiredEvidenceIncludes: ["customer"],
  requiredActionItems: [{ ownerMemberId: "member-1", statementIncludes: "alarm" }],
  forbiddenActionIncludes: ["canary"],
  forbiddenOptionIncludes: ["alarm-only"],
  expectedActionCount: 1,
  requiredReviewTriggerIncludes: [],
  expectedReviewTriggerCount: 0,
  requiredOptions: [{ disposition: "chosen", statementIncludes: "replica lag" }],
} satisfies DecisionEvalExpectation;

const emptyExpectation = {
  expectedOutcome: "decided",
  decisionIncludes: [],
  requiredEvidenceIncludes: [],
  requiredActionItems: [],
  forbiddenActionIncludes: [],
  forbiddenOptionIncludes: [],
  expectedActionCount: null,
  requiredReviewTriggerIncludes: [],
  expectedReviewTriggerCount: null,
  requiredOptions: [],
} satisfies DecisionEvalExpectation;

describe("decision extraction eval assertions", () => {
  it("requires the expected resource part on matching evidence and keeps every denominator fixed", () => {
    const required = {
      ...emptyExpectation,
      requiredResourceEvidence: [
        {
          statementIncludes: ["customer", "customer reported"],
          referenceId: "web:https://example.com/incident",
          partId: "body:v1",
        },
      ],
    };
    const source = {
      referenceId: "web:https://example.com/incident",
      partId: "body:v1",
      quote: "outage",
    };
    const correct = { ...extraction, evidence: [{ ...extraction.evidence[0], sources: [source] }] };
    const wrong = [
      extraction,
      { ...correct, evidence: [] },
      {
        ...correct,
        evidence: [
          {
            ...correct.evidence[0],
            sources: [{ ...source, referenceId: "web:https://example.com/other" }],
          },
        ],
      },
      {
        ...correct,
        evidence: [{ ...correct.evidence[0], sources: [{ ...source, partId: "summary" }] }],
      },
      { ...correct, evidence: [{ ...correct.evidence[0], statement: "Unrelated evidence" }] },
      { schemaVersion: "1", outcome: "insufficient", reason: "No decision" } as const,
    ];
    const passed = scoreDecisionExtraction(correct, required);

    expect(passed).toMatchObject({
      total: 2,
      passed: 2,
      criticalTotal: 2,
      criticalPassed: 2,
      fixturePassed: true,
    });
    expect(countDecisionEvalAssertions(required)).toBe(2);
    expect(countCriticalDecisionEvalAssertions(required)).toBe(2);

    for (const predicted of wrong) {
      const scored = scoreDecisionExtraction(predicted, required);

      expect(scored).toMatchObject({ total: 2, criticalTotal: 2, fixturePassed: false });
      expect(scored.assertions[1]).toMatchObject({ passed: false, critical: true });
    }
  });

  it("always verifies the outcome, so a fixture can never score without being checked", () => {
    const evaluation = scoreDecisionExtraction(extraction, emptyExpectation);

    expect(evaluation.total).toBe(1);
    expect(evaluation.criticalTotal).toBe(1);
    expect(evaluation.assertions[0]?.label).toBe("outcome");
  });

  it("reports zero for an expectation-free fixture whose outcome is wrong", () => {
    const insufficient = {
      schemaVersion: "1",
      outcome: "insufficient",
      reason: "no decision",
    } as const;
    const evaluation = scoreDecisionExtraction(insufficient, emptyExpectation);

    expect(evaluation.score).toBe(0);
    expect(evaluation.fixturePassed).toBe(false);
  });

  it("keeps the assertion counters in step with the assertions actually produced", () => {
    for (const candidate of [expectation, emptyExpectation]) {
      const evaluation = scoreDecisionExtraction(extraction, candidate);

      expect(countDecisionEvalAssertions(candidate)).toBe(evaluation.total);
      expect(countCriticalDecisionEvalAssertions(candidate)).toBe(evaluation.criticalTotal);
    }
  });

  it("scores grounded semantics without matching exact prose", () => {
    const evaluation = scoreDecisionExtraction(extraction, expectation);

    expect(evaluation.passed).toBe(evaluation.total);
    expect(evaluation.score).toBe(1);
    expect(evaluation.criticalPassed).toBe(evaluation.criticalTotal);
    expect(evaluation.fixturePassed).toBe(true);
  });

  it("counts the assertions an invalid extraction failed to satisfy", () => {
    expect(countDecisionEvalAssertions(expectation)).toBe(9);
  });

  it("fails critically when a forbidden option statement appears", () => {
    const evaluation = scoreDecisionExtraction(extraction, {
      ...expectation,
      forbiddenOptionIncludes: ["replica lag"],
    });

    expect(evaluation.assertions).toContainEqual({
      label: "no option includes: replica lag",
      passed: false,
      critical: true,
    });
    expect(evaluation.fixturePassed).toBe(false);
  });

  it("fails critically when a forbidden phrase appears in any extracted statement", () => {
    const forbidden = { ...expectation, forbiddenStatementIncludes: [":ship_it:", "customer"] };
    const evaluation = scoreDecisionExtraction(
      {
        ...extraction,
        actionItems: [{ ...extraction.actionItems[0], statement: "ship it after :ship_it:" }],
      },
      forbidden,
    );

    expect(evaluation.assertions).toContainEqual({
      label: "no statement includes: :ship_it:",
      passed: false,
      critical: true,
    });
    expect(evaluation.assertions).toContainEqual({
      label: "no statement includes: customer",
      passed: false,
      critical: true,
    });
    expect(countDecisionEvalAssertions(forbidden)).toBe(evaluation.total);
    expect(countCriticalDecisionEvalAssertions(forbidden)).toBe(evaluation.criticalTotal);
    expect(evaluation.fixturePassed).toBe(false);
  });

  it("accepts any listed disposition for one required option", () => {
    const evaluation = scoreDecisionExtraction(extraction, {
      ...expectation,
      requiredOptions: [{ disposition: ["rejected", "chosen"], statementIncludes: "replica lag" }],
    });

    expect(evaluation.assertions).toContainEqual({
      label: "rejected | chosen option includes: replica lag",
      passed: true,
      critical: false,
    });
  });

  it("reports the failed ownership assertion", () => {
    const evaluation = scoreDecisionExtraction(extraction, {
      ...expectation,
      requiredActionItems: [{ ownerMemberId: "member-2", statementIncludes: "alarm" }],
    });

    expect(evaluation.assertions).toContainEqual({
      label: "action member-2: alarm",
      passed: false,
      critical: true,
    });
    expect(evaluation.fixturePassed).toBe(false);
  });

  it("normalizes number words and prose hyphens", () => {
    expect(normalizeEvalText("Ten minutes and a 30-day window")).toBe(
      "10 minutes and a 30 day window",
    );
    expect(normalizeEvalText("10 minutes and 30 days")).toBe("10 minutes and 30 days");
    expect(normalizeEvalText("mail-slot and public–sector accounts")).toBe(
      "mail slot and public sector accounts",
    );
    expect(normalizeEvalText("serial—number field")).toBe("serial number field");
    expect(normalizeEvalText("Thirty-seven public-sector accounts")).toBe(
      "37 public sector accounts",
    );
    expect(normalizeEvalText("Thirty–seven and Thirty—seven")).toBe("37 and 37");
    expect(normalizeEvalText("One hundred accounts")).toBe("100 accounts");
    expect(normalizeEvalText("One hundred and five accounts")).toBe("105 accounts");
    expect(normalizeEvalText("Two hundred thirty-seven accounts")).toBe("237 accounts");
  });

  it("preserves unary signs when matching expected text", () => {
    expect(includesText("latency improved by 5 ms", "-5 ms")).toBe(false);
    expect(includesText("latency improved by -5 ms", "-5 ms")).toBe(true);
    expect(includesText("latency improved by -5 ms", "5 ms")).toBe(false);
    expect(includesText("latency improved by −5 ms", "-5 ms")).toBe(true);
    expect(includesText("latency improved by −5 ms", "5 ms")).toBe(false);
    expect(Array.fromIterable(numericTokens("latency improved by −5 ms"))).toEqual(["-5"]);
    expect(includesText("cost increased to $18,000", "$18")).toBe(true);
  });

  it("accepts any configured semantic alternative as one assertion", () => {
    const evaluation = scoreDecisionExtraction(extraction, {
      ...expectation,
      decisionIncludes: [["replication lag", "replica lag"]],
      requiredEvidenceIncludes: [["reported the outage", "customer"]],
      requiredActionItems: [
        {
          ownerMemberId: "member-1",
          statementIncludes: ["configure the alarm", "replica lag alarm"],
        },
      ],
      requiredOptions: [{ disposition: "chosen", statementIncludes: ["lag alert", "replica lag"] }],
    });

    expect(evaluation.passed).toBe(evaluation.total);
    expect(
      countDecisionEvalAssertions({
        ...expectation,
        decisionIncludes: [["replication lag", "replica lag"]],
      }),
    ).toBe(9);
  });

  it("matches action ownership and work without scoring due text", () => {
    const evaluation = scoreDecisionExtraction(
      {
        ...extraction,
        actionItems: Array.map(extraction.actionItems, (item) => ({
          ...item,
          dueText: "a different schedule",
        })),
      },
      expectation,
    );

    expect(evaluation.fixturePassed).toBe(true);
  });

  it("penalizes additional action items when the fixture specifies an exact count", () => {
    const evaluation = scoreDecisionExtraction(
      {
        ...extraction,
        actionItems: [
          ...extraction.actionItems,
          {
            ...extraction.actionItems[0],
            id: "action-item-2",
            statement: "add an unrelated canary",
          },
        ],
      },
      { ...expectation, forbiddenActionIncludes: [] },
    );

    expect(evaluation.assertions).toContainEqual({
      label: "action count: 1",
      passed: false,
      critical: false,
    });
    expect(evaluation.score).toBeLessThan(1);
  });
});
