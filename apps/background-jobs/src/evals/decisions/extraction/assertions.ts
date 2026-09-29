import type { DecidedDecisionExtraction, DecisionExtraction } from "@reintersect/decisions";
import { Array, Option, Schema } from "effect";
import { GoldResourceSourceSchema } from "#evals/decisions/graph/gold";
import {
  expectedTextLabel,
  IncludedTextExpectationSchema,
  IncludedTextSchema,
  includesText,
} from "#evals/text";

const ActionItemExpectationSchema = Schema.Struct({
  ownerMemberId: Schema.String.pipe(Schema.nonEmptyString()),
  statementIncludes: IncludedTextExpectationSchema,
});

const DispositionSchema = Schema.Literal("chosen", "rejected", "superseded", "deferred");

const DispositionExpectationSchema = Schema.Union(
  DispositionSchema,
  Schema.Array(DispositionSchema).pipe(Schema.minItems(1)),
);

type DispositionExpectation = typeof DispositionExpectationSchema.Type;

const matchesDisposition = (
  actual: typeof DispositionSchema.Type,
  expected: DispositionExpectation,
) => Array.ensure(expected).some((value) => value === actual);

const dispositionLabel = (expected: DispositionExpectation) =>
  Array.join(Array.ensure(expected), " | ");

const OptionExpectationSchema = Schema.Struct({
  disposition: DispositionExpectationSchema,
  statementIncludes: IncludedTextExpectationSchema,
  dispositionReasonIncludes: Schema.optional(IncludedTextExpectationSchema),
});

const DecisionEvalExpectationSchema = Schema.Struct({
  expectedOutcome: Schema.Literal("decided", "insufficient"),
  decisionIncludes: Schema.Array(IncludedTextExpectationSchema),
  requiredEvidenceIncludes: Schema.Array(IncludedTextExpectationSchema),
  requiredResourceEvidence: Schema.optional(
    Schema.Array(
      Schema.extend(
        GoldResourceSourceSchema,
        Schema.Struct({ statementIncludes: IncludedTextExpectationSchema }),
      ),
    ),
  ),
  requiredActionItems: Schema.Array(ActionItemExpectationSchema),
  forbiddenActionIncludes: Schema.Array(IncludedTextSchema),
  forbiddenOptionIncludes: Schema.Array(IncludedTextSchema),
  expectedActionCount: Schema.NullOr(Schema.Number.pipe(Schema.int(), Schema.nonNegative())),
  requiredReviewTriggerIncludes: Schema.Array(IncludedTextSchema),
  expectedReviewTriggerCount: Schema.NullOr(Schema.Number.pipe(Schema.int(), Schema.nonNegative())),
  requiredOptions: Schema.Array(OptionExpectationSchema),
  forbiddenStatementIncludes: Schema.optional(Schema.Array(IncludedTextSchema)),
});

export const DecisionEvalExpectationsSchema = Schema.Record({
  key: Schema.String,
  value: DecisionEvalExpectationSchema,
});

export type DecisionEvalExpectation = typeof DecisionEvalExpectationSchema.Type;

interface Assertion {
  label: string;
  passed: boolean;
  critical: boolean;
}

const assertion = (label: string, passed: boolean, critical = false): Assertion => ({
  label,
  passed,
  critical,
});

const extractedStatements = (decided: DecidedDecisionExtraction) => [
  decided.decision.statement,
  ...Array.map(
    [
      ...decided.goals,
      ...decided.evidence,
      ...decided.options,
      ...decided.actionItems,
      ...decided.reviewTriggers,
      ...decided.unresolvedQuestions,
    ],
    (node) => node.statement,
  ),
  ...Array.filterMap(decided.goals, (goal) => Option.fromNullable(goal.successCriteria)),
  ...Array.filterMap(decided.options, (option) =>
    option.disposition === "chosen" ? Option.none() : Option.fromNullable(option.dispositionReason),
  ),
];

export const countDecisionEvalAssertions = (expectation: DecisionEvalExpectation) =>
  1 +
  expectation.decisionIncludes.length +
  expectation.requiredEvidenceIncludes.length +
  (expectation.requiredResourceEvidence ?? []).length +
  expectation.requiredActionItems.length +
  expectation.forbiddenActionIncludes.length +
  expectation.forbiddenOptionIncludes.length +
  (expectation.expectedActionCount === null ? 0 : 1) +
  expectation.requiredReviewTriggerIncludes.length +
  (expectation.expectedReviewTriggerCount === null ? 0 : 1) +
  expectation.requiredOptions.length +
  (expectation.forbiddenStatementIncludes ?? []).length +
  Array.filter(
    expectation.requiredOptions,
    (option) => option.dispositionReasonIncludes !== undefined,
  ).length;

export const countCriticalDecisionEvalAssertions = (expectation: DecisionEvalExpectation) =>
  1 +
  (expectation.requiredResourceEvidence ?? []).length +
  expectation.decisionIncludes.length +
  expectation.requiredActionItems.length +
  expectation.forbiddenActionIncludes.length +
  expectation.forbiddenOptionIncludes.length +
  (expectation.forbiddenStatementIncludes ?? []).length;

export const scoreDecisionExtraction = (
  extraction: DecisionExtraction,
  expectation: DecisionEvalExpectation,
) => {
  const decided = extraction.outcome === "decided" ? extraction : null;
  const actionItems = decided?.actionItems ?? [];
  const reviewTriggers = decided?.reviewTriggers ?? [];
  const options = decided?.options ?? [];
  const evidence = decided?.evidence ?? [];
  const statements = decided === null ? [] : extractedStatements(decided);

  const assertions = [
    assertion("outcome", extraction.outcome === expectation.expectedOutcome, true),
    ...Array.map(expectation.decisionIncludes, (expected) =>
      assertion(
        `decision includes: ${expectedTextLabel(expected)}`,
        decided !== null && includesText(decided.decision.statement, expected),
        true,
      ),
    ),
    ...Array.map(expectation.requiredEvidenceIncludes, (expected) =>
      assertion(
        `evidence includes: ${expectedTextLabel(expected)}`,
        Array.some(evidence, ({ statement }) => includesText(statement, expected)),
      ),
    ),
    ...Array.map(expectation.requiredResourceEvidence ?? [], (expected) =>
      assertion(
        `resource evidence ${expected.referenceId} ${expected.partId}: ${expectedTextLabel(expected.statementIncludes)}`,
        Array.some(
          evidence,
          ({ statement, sources }) =>
            includesText(statement, expected.statementIncludes) &&
            Array.some(
              sources,
              (source) =>
                "referenceId" in source &&
                source.referenceId === expected.referenceId &&
                source.partId === expected.partId,
            ),
        ),
        true,
      ),
    ),
    ...Array.map(expectation.requiredActionItems, (expected) =>
      assertion(
        `action ${expected.ownerMemberId}: ${expectedTextLabel(expected.statementIncludes)}`,
        Array.some(
          actionItems,
          ({ ownerMemberId, statement }) =>
            ownerMemberId === expected.ownerMemberId &&
            includesText(statement, expected.statementIncludes),
        ),
        true,
      ),
    ),
    ...Array.map(expectation.forbiddenActionIncludes, (expected) =>
      assertion(
        `no action includes: ${expected}`,
        !Array.some(actionItems, ({ statement }) => includesText(statement, expected)),
        true,
      ),
    ),
    ...Array.map(expectation.forbiddenOptionIncludes, (expected) =>
      assertion(
        `no option includes: ${expected}`,
        !Array.some(options, ({ statement }) => includesText(statement, expected)),
        true,
      ),
    ),
    ...Array.map(expectation.forbiddenStatementIncludes ?? [], (expected) =>
      assertion(
        `no statement includes: ${expected}`,
        !Array.some(statements, (statement) => includesText(statement, expected)),
        true,
      ),
    ),
    ...(expectation.expectedActionCount === null
      ? []
      : [
          assertion(
            `action count: ${expectation.expectedActionCount}`,
            actionItems.length === expectation.expectedActionCount,
          ),
        ]),
    ...Array.map(expectation.requiredReviewTriggerIncludes, (expected) =>
      assertion(
        `review trigger includes: ${expected}`,
        Array.some(reviewTriggers, ({ statement }) => includesText(statement, expected)),
      ),
    ),
    ...(expectation.expectedReviewTriggerCount === null
      ? []
      : [
          assertion(
            `review trigger count: ${expectation.expectedReviewTriggerCount}`,
            reviewTriggers.length === expectation.expectedReviewTriggerCount,
          ),
        ]),
    ...Array.map(expectation.requiredOptions, (expected) =>
      assertion(
        `${dispositionLabel(expected.disposition)} option includes: ${expectedTextLabel(expected.statementIncludes)}`,
        Array.some(
          options,
          ({ disposition, statement }) =>
            matchesDisposition(disposition, expected.disposition) &&
            includesText(statement, expected.statementIncludes),
        ),
      ),
    ),
    ...Array.filterMap(expectation.requiredOptions, (expected) =>
      Option.fromNullable(expected.dispositionReasonIncludes).pipe(
        Option.map((dispositionReasonIncludes) =>
          assertion(
            `${dispositionLabel(expected.disposition)} option reason includes: ${expectedTextLabel(dispositionReasonIncludes)}`,
            Array.some(
              options,
              (option) =>
                option.disposition !== "chosen" &&
                matchesDisposition(option.disposition, expected.disposition) &&
                includesText(option.statement, expected.statementIncludes) &&
                option.dispositionReason !== null &&
                includesText(option.dispositionReason, dispositionReasonIncludes),
            ),
          ),
        ),
      ),
    ),
  ];
  const passed = Array.filter(assertions, (item) => item.passed).length;
  const criticalAssertions = Array.filter(assertions, (item) => item.critical);
  const criticalPassed = Array.filter(criticalAssertions, (item) => item.passed).length;
  const criticalTotal = criticalAssertions.length;

  return {
    passed,
    total: assertions.length,
    score: assertions.length === 0 ? 1 : passed / assertions.length,
    criticalPassed,
    criticalTotal,
    fixturePassed: criticalPassed === criticalTotal,
    assertions,
  };
};
