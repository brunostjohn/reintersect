import type { ConversationIndex } from "#conversation/index";
import type { DecisionExtractionWire, DecisionSource } from "#schemas";
import type { Checked, DecisionValidationPath } from "#shared/types";
import { Array } from "effect";
import { checked } from "#shared/validation";
import { validateActionOwnership } from "./actionOwnershipValidation";
import {
  normalizeQuotedStatement,
  validateCallAdoption,
  validateQuotedSources,
  validateReviewTrigger,
} from "./fieldValidation";

type DecidedExtractionWire = Extract<DecisionExtractionWire, { outcome: "decided" }>;

interface QuotedStatement {
  readonly contributors: readonly {
    readonly memberId: string;
    readonly kind: string;
  }[];
  readonly sources: readonly DecisionSource[];
}

export const validateExtractionGrounding = (
  conversationIndex: ConversationIndex,
  wire: DecidedExtractionWire,
): Checked<DecidedExtractionWire> => {
  const normalizeStatement = <A extends QuotedStatement>(
    path: DecisionValidationPath,
    statement: A,
  ) =>
    normalizeQuotedStatement({
      index: conversationIndex,
      path,
      statement,
    });
  const decisionResult = normalizeStatement(["decision"], wire.decision);
  const adoptionIssues = [
    ...validateCallAdoption({
      index: conversationIndex,
      path: ["decision", "sources"],
      sources: wire.decision.sources,
    }),
    ...Array.flatMap(wire.options, (option, index) =>
      option.disposition === "chosen"
        ? validateCallAdoption({
            index: conversationIndex,
            path: ["options", index, "sources"],
            sources: option.sources,
          })
        : [],
    ),
  ];
  const evidenceResults = Array.map(wire.evidence, (item, index) =>
    normalizeStatement(["evidence", index], item),
  );
  const goalResults = Array.map(wire.goals, (item, index) =>
    normalizeStatement(["goals", index], item),
  );
  const goalCriteriaIssues = Array.map(wire.goals, (item, index) =>
    validateQuotedSources({
      index: conversationIndex,
      path: ["goals", index, "successCriteriaSources"],
      sources: item.successCriteriaSources ?? [],
    }),
  );
  const optionResults = Array.map(wire.options, (item, index) =>
    normalizeStatement(["options", index], item),
  );
  const questionResults = Array.map(wire.unresolvedQuestions, (item, index) =>
    normalizeStatement(["unresolvedQuestions", index], item),
  );
  const ownershipIssues = Array.map(wire.actionItems, (item, index) =>
    validateActionOwnership({
      actionItem: item,
      index: conversationIndex,
      path: ["actionItems", index],
    }),
  );
  const reviewTriggerIssues = Array.map(wire.reviewTriggers, (item, index) =>
    validateReviewTrigger({
      index: conversationIndex,
      path: ["reviewTriggers", index],
      reviewTrigger: item,
    }),
  );
  const dispositionIssues = Array.map(wire.options, (item, index) =>
    item.disposition === "chosen"
      ? []
      : validateQuotedSources({
          index: conversationIndex,
          path: ["options", index, "dispositionSources"],
          sources: item.dispositionSources,
        }),
  );
  const entitySourceIssues = Array.map(wire.entities, (item, index) =>
    validateQuotedSources({
      index: conversationIndex,
      path: ["entities", index, "sources"],
      sources: item.sources,
    }),
  );

  const normalized = {
    ...wire,
    decision: decisionResult.value,
    goals: Array.map(goalResults, (result) => result.value),
    evidence: Array.map(evidenceResults, (result) => result.value),
    options: Array.map(optionResults, (result) => result.value),
    unresolvedQuestions: Array.map(questionResults, (result) => result.value),
  } satisfies DecidedExtractionWire;

  return checked(normalized, [
    ...decisionResult.issues,
    ...adoptionIssues,
    ...Array.flatMap(goalResults, (result) => result.issues),
    ...Array.flatMap(entitySourceIssues, (issues) => issues),
    ...Array.flatMap(goalCriteriaIssues, (issues) => issues),
    ...Array.flatMap(evidenceResults, (result) => result.issues),
    ...Array.flatMap(optionResults, (result) => result.issues),
    ...Array.flatMap(questionResults, (result) => result.issues),
    ...Array.flatMap(ownershipIssues, (issues) => issues),
    ...Array.flatMap(reviewTriggerIssues, (issues) => issues),
    ...Array.flatMap(dispositionIssues, (issues) => issues),
  ]);
};
