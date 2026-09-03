import type { ConversationIndex } from "#conversation/index";
import type { DecisionExtractionWire } from "#schemas";
import type { DecisionValidationPath } from "#shared/types";
import { Array } from "effect";
import { checked } from "#shared/validation";
import { validateActionOwnership } from "./actionOwnershipValidation";
import {
  normalizeQuotedStatement,
  validateQuotedSources,
  validateReviewTrigger,
} from "./fieldValidation";

type DecidedExtractionWire = Extract<DecisionExtractionWire, { outcome: "decided" }>;

interface QuotedStatement {
  readonly contributors: readonly {
    readonly memberId: string;
    readonly kind: string;
  }[];
  readonly sources: readonly { readonly messageId: string; readonly quote: string | null }[];
}

export const validateExtractionGrounding = (
  conversationIndex: ConversationIndex,
  wire: DecidedExtractionWire,
) => {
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
  const evidenceResults = Array.map(wire.evidence, (item, index) =>
    normalizeStatement(["evidence", index], item),
  );
  const goalResults = Array.map(wire.goals, (item, index) =>
    normalizeStatement(["goals", index], item),
  );
  const goalCriteriaResults = Array.map(wire.goals, (item, index) =>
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
  const ownershipResults = Array.map(wire.actionItems, (item, index) =>
    validateActionOwnership({
      actionItem: item,
      index: conversationIndex,
      path: ["actionItems", index],
    }),
  );
  const reviewTriggerResults = Array.map(wire.reviewTriggers, (item, index) =>
    validateReviewTrigger({
      index: conversationIndex,
      path: ["reviewTriggers", index],
      reviewTrigger: item,
    }),
  );
  const dispositionResults = Array.map(wire.options, (item, index) =>
    item.disposition === "chosen"
      ? checked(undefined)
      : validateQuotedSources({
          index: conversationIndex,
          path: ["options", index, "dispositionSources"],
          sources: item.dispositionSources,
        }),
  );
  const entitySourceResults = Array.map(wire.entities, (item, index) =>
    validateQuotedSources({
      index: conversationIndex,
      path: ["entities", index, "sources"],
      sources: item.sources,
    }),
  );

  return {
    decisionResult,
    evidenceResults,
    goalResults,
    optionResults,
    questionResults,
    results: [
      decisionResult,
      ...goalResults,
      ...entitySourceResults,
      ...goalCriteriaResults,
      ...evidenceResults,
      ...optionResults,
      ...questionResults,
      ...ownershipResults,
      ...reviewTriggerResults,
      ...dispositionResults,
    ],
  };
};
