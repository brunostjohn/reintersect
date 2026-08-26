import type { DecisionConversation, DecisionExtractionWire } from "#schemas";
import type { DecisionReferenceError } from "#shared/referenceValidation";
import type { DecisionExtractionShapeError } from "#shared/validationError";
import { Array, Effect, Either, HashMap, HashSet, Option, pipe } from "effect";
import { validateActionOwnership } from "./actionOwnershipValidation";
import {
  normalizeQuotedStatement,
  validateReviewTrigger,
  validateSourceQuotes,
  validateSources,
} from "./fieldValidation";

type DecidedExtractionWire = Extract<DecisionExtractionWire, { outcome: "decided" }>;
type GroundingError = DecisionReferenceError | DecisionExtractionShapeError;

interface QuotedStatement {
  readonly contributors: readonly {
    readonly memberId: string;
    readonly kind: string;
  }[];
  readonly sources: readonly { readonly messageId: string; readonly quote: string | null }[];
}

const issueLine = (error: GroundingError) =>
  error._tag === "DecisionReferenceError"
    ? `${error.field}: Unknown reference "${error.value}"`
    : `${error.field}: ${error.reason}`;

const indexedField = (field: string, index: number) => `${field}[${index}]`;

export const groundingIssueLines = (results: readonly Either.Either<unknown, GroundingError>[]) =>
  pipe(results, Array.filterMap(Either.getLeft), Array.map(issueLine));

export const validateExtractionGrounding = Effect.fn("decision.validateExtractionGrounding")(
  function* (conversation: DecisionConversation, wire: DecidedExtractionWire) {
    const messageIds = HashSet.fromIterable(
      Array.map(conversation.messages, (item) => item.messageId),
    );
    const messageAuthors = HashMap.fromIterable(
      Array.map(conversation.messages, (item) => [item.messageId, item.authorMemberId] as const),
    );
    const messages = HashMap.fromIterable(
      Array.map(conversation.messages, (item) => [item.messageId, item] as const),
    );
    const memberIds = HashSet.fromIterable(
      Array.map(conversation.members, (item) => item.memberId),
    );
    const members = HashMap.fromIterable(
      Array.map(conversation.members, (item) => [item.memberId, item] as const),
    );
    const segmentText = (segments: DecisionConversation["title"]) =>
      pipe(
        segments,
        Array.map((segment) =>
          segment.type === "text"
            ? segment.text
            : pipe(
                HashMap.get(members, segment.memberId),
                Option.map((member) => `@${member.displayName}`),
                Option.getOrElse(() => ""),
              ),
        ),
        Array.join(""),
      );
    const messageText = HashMap.fromIterable(
      Array.map(
        conversation.messages,
        (item) =>
          [
            item.messageId,
            item.parentMessageId === null
              ? `${segmentText(conversation.title)}\n${segmentText(item.content)}`
              : segmentText(item.content),
          ] as const,
      ),
    );
    const statementIndexes = { memberIds, messageAuthors, messageIds };
    const normalizeStatement = <A extends QuotedStatement>(field: string, statement: A) =>
      Effect.either(
        normalizeQuotedStatement({
          ...statementIndexes,
          field,
          messageText,
          statement,
        }),
      );
    const validateQuotedSources = (
      field: string,
      sources: readonly { readonly messageId: string; readonly quote: string | null }[],
    ) =>
      Effect.either(
        validateSources({
          messageIds,
          field,
          sourceMessageIds: Array.map(sources, (source) => source.messageId),
        }).pipe(Effect.zipRight(validateSourceQuotes({ field, messageText, sources }))),
      );

    const decisionResult = yield* normalizeStatement("decision", wire.decision);
    const evidenceResults = yield* Effect.forEach(wire.evidence, (item, index) =>
      normalizeStatement(indexedField("evidence", index), item),
    );
    const goalResults = yield* Effect.forEach(wire.goals, (item, index) =>
      normalizeStatement(indexedField("goals", index), item),
    );
    const goalCriteriaResults = yield* Effect.forEach(wire.goals, (item, index) =>
      validateQuotedSources(
        `${indexedField("goals", index)}.successCriteriaSources`,
        item.successCriteriaSources ?? [],
      ),
    );
    const optionResults = yield* Effect.forEach(wire.options, (item, index) =>
      normalizeStatement(indexedField("options", index), item),
    );
    const questionResults = yield* Effect.forEach(wire.unresolvedQuestions, (item, index) =>
      normalizeStatement(indexedField("unresolvedQuestions", index), item),
    );
    const ownershipResults = yield* Effect.forEach(wire.actionItems, (item, index) =>
      Effect.either(
        validateActionOwnership({
          actionItem: item,
          members,
          field: indexedField("actionItems", index),
          messages,
          messageIds,
          messageText,
        }),
      ),
    );
    const reviewTriggerResults = yield* Effect.forEach(wire.reviewTriggers, (item, index) =>
      Effect.either(
        validateReviewTrigger({
          field: indexedField("reviewTriggers", index),
          messageIds,
          messageText,
          reviewTrigger: item,
        }),
      ),
    );
    const dispositionResults = yield* Effect.forEach(wire.options, (item, index) =>
      item.disposition === "chosen"
        ? Effect.succeed(Either.right(undefined))
        : validateQuotedSources(
            `${indexedField("options", index)}.dispositionSources`,
            item.dispositionSources,
          ),
    );
    const entitySourceResults = yield* Effect.forEach(wire.entities, (item, index) =>
      validateQuotedSources(`${indexedField("entities", index)}.sources`, item.sources),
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
  },
);
