import type { DecisionReferenceError } from "./referenceValidation";
import type {
  DecidedDecisionExtraction,
  DecisionConversation,
  DecisionExtraction,
  DecisionExtractionWire,
  DecisionMember,
} from "./schemas";
import type { DecisionExtractionShapeError } from "./validationError";
import { createId } from "@paralleldrive/cuid2";
import { Array, Effect, Either, HashMap, HashSet, Option, pipe, type Schema } from "effect";
import { validateActionOwnership } from "./actionOwnershipValidation";
import { conversationInvariants } from "./conversationInvariants";
import {
  normalizeActionItems,
  normalizeQuotedStatement,
  validateReviewTrigger,
  validateSourceQuotes,
  validateSources,
} from "./extractionFieldValidation";
import { decidedExtractionInvariants } from "./extractionInvariants";
import { DecisionExtractionValidationError } from "./validationError";

type GroundingError = DecisionReferenceError | DecisionExtractionShapeError;

type RelatedMember = DecidedDecisionExtraction["relatedMembers"][number];

interface RelationCandidate {
  memberId: string;
  sourceMessageIds: readonly string[];
}

const issueLine = (error: GroundingError) =>
  error._tag === "DecisionReferenceError"
    ? `${error.field}: Unknown reference "${error.value}"`
    : `${error.field}: ${error.reason}`;

const invariantLine = (item: Schema.FilterIssue) =>
  `${Array.join(Array.map(item.path, String), ".")}: ${item.message}`;

const withFallback = <A, E>(items: readonly A[], results: readonly Either.Either<A, E>[]) =>
  Array.zipWith(results, items, (result, item) => Either.getOrElse(result, () => item));

type StoredIds = HashMap.HashMap<string, string>;

const assignStoredIds = <A extends { readonly id: string }>(items: readonly A[]) =>
  HashMap.fromIterable(Array.map(items, (item) => [item.id, createId()] as const));

const storedId = (stored: StoredIds, wireId: string) =>
  Option.getOrElse(HashMap.get(stored, wireId), () => wireId);

const storedIdRefs = (stored: StoredIds, wireIds: readonly string[]) =>
  Array.map(wireIds, (wireId) => storedId(stored, wireId));

const withStoredIds = <A extends { readonly id: string }>(stored: StoredIds, items: readonly A[]) =>
  Array.map(items, (item) => ({ ...item, id: storedId(stored, item.id) }));

const contributedRelations = (item: {
  contributors: readonly { readonly memberId: string }[];
  sourceMessageIds: readonly string[];
}) =>
  Array.map(
    item.contributors,
    (contributor): RelationCandidate => ({
      memberId: contributor.memberId,
      sourceMessageIds: item.sourceMessageIds,
    }),
  );

const deriveRelatedMembers = (
  members: readonly DecisionMember[],
  extraction: Omit<DecidedDecisionExtraction, "members" | "relatedMembers" | "schemaVersion">,
) => {
  const quotedSourceIds = (item: {
    contributors: readonly { readonly memberId: string }[];
    sources: readonly { readonly messageId: string }[];
  }) => ({
    contributors: item.contributors,
    sourceMessageIds: Array.map(item.sources, (source) => source.messageId),
  });
  const contributorRelations = pipe(
    [
      quotedSourceIds(extraction.decision),
      ...Array.map(extraction.goals, quotedSourceIds),
      ...Array.map(extraction.evidence, quotedSourceIds),
      ...Array.map(extraction.options, quotedSourceIds),
      ...Array.map(extraction.unresolvedQuestions, quotedSourceIds),
    ],
    Array.flatMap(contributedRelations),
    Array.appendAll(
      pipe(
        extraction.actionItems,
        Array.filterMap((item) =>
          Option.fromNullable(item.assignedByMemberId).pipe(
            Option.map((memberId) => ({
              memberId,
              sourceMessageIds: Array.map(item.ownershipSources, (source) => source.messageId),
            })),
          ),
        ),
      ),
    ),
  );
  const ownerRelations = Array.map(
    extraction.actionItems,
    (item): RelationCandidate => ({
      memberId: item.ownerMemberId,
      sourceMessageIds: Array.map(item.ownershipSources, (source) => source.messageId),
    }),
  );
  const relations = Array.appendAll(contributorRelations, ownerRelations);
  const relatedIds = HashSet.fromIterable(Array.map(relations, (item) => item.memberId));
  const ownerIds = HashSet.fromIterable(Array.map(ownerRelations, (item) => item.memberId));

  return pipe(
    members,
    Array.filter((member) => HashSet.has(relatedIds, member.memberId)),
    Array.map((member): RelatedMember => {
      const isOwner = HashSet.has(ownerIds, member.memberId);
      const sourceMessageIds = pipe(
        relations,
        Array.filter((relation) => relation.memberId === member.memberId),
        Array.flatMap((relation) => relation.sourceMessageIds),
        HashSet.fromIterable,
        Array.fromIterable,
      );

      return isOwner
        ? { memberId: member.memberId, role: "action_owner", sourceMessageIds }
        : { memberId: member.memberId, role: "contributor", sourceMessageIds };
    }),
  );
};

export const decodeDecisionExtraction = Effect.fn("decision.decodeExtraction")(function* (
  conversation: DecisionConversation,
  wire: DecisionExtractionWire,
) {
  const conversationIssues = Array.map(
    conversationInvariants(conversation),
    (item) => `conversation.${invariantLine(item)}`,
  );

  if (Array.isNonEmptyReadonlyArray(conversationIssues)) {
    return yield* new DecisionExtractionValidationError({ issues: conversationIssues });
  }

  if (wire.outcome === "insufficient") {
    return {
      schemaVersion: "1",
      outcome: "insufficient",
      reason: wire.reason,
    } satisfies DecisionExtraction;
  }

  const messageIds = HashSet.fromIterable(
    Array.map(conversation.messages, (item) => item.messageId),
  );
  const messageAuthors = HashMap.fromIterable(
    Array.map(conversation.messages, (item) => [item.messageId, item.authorMemberId] as const),
  );
  const messages = HashMap.fromIterable(
    Array.map(conversation.messages, (item) => [item.messageId, item] as const),
  );
  const memberIds = HashSet.fromIterable(Array.map(conversation.members, (item) => item.memberId));
  const members = HashMap.fromIterable(
    Array.map(conversation.members, (item) => [item.memberId, item] as const),
  );
  const messageText = HashMap.fromIterable(
    Array.map(
      conversation.messages,
      (item) =>
        [
          item.messageId,
          pipe(
            item.content,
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
          ),
        ] as const,
    ),
  );
  const statementIndexes = { memberIds, messageAuthors, messageIds };

  const decisionResult = yield* Effect.either(
    normalizeQuotedStatement({
      ...statementIndexes,
      field: "decision",
      messageText,
      statement: wire.decision,
    }),
  );
  const evidenceResults = yield* Effect.forEach(wire.evidence, (item, index) =>
    Effect.either(
      normalizeQuotedStatement({
        ...statementIndexes,
        field: `evidence.${index}`,
        messageText,
        statement: item,
      }),
    ),
  );
  const goalResults = yield* Effect.forEach(wire.goals, (item, index) =>
    Effect.either(
      normalizeQuotedStatement({
        ...statementIndexes,
        field: `goals.${index}`,
        messageText,
        statement: item,
      }),
    ),
  );
  const goalCriteriaResults = yield* Effect.forEach(wire.goals, (item, index) => {
    const criteriaSources = item.successCriteriaSources ?? [];

    return Effect.either(
      validateSources({
        messageIds,
        field: `goals.${index}.successCriteriaSources`,
        sourceMessageIds: Array.map(criteriaSources, (source) => source.messageId),
      }).pipe(
        Effect.zipRight(
          validateSourceQuotes({
            field: `goals.${index}.successCriteriaSources`,
            messageText,
            sources: criteriaSources,
          }),
        ),
      ),
    );
  });
  const optionResults = yield* Effect.forEach(wire.options, (item, index) =>
    Effect.either(
      normalizeQuotedStatement({
        ...statementIndexes,
        field: `options.${index}`,
        messageText,
        statement: item,
      }),
    ),
  );
  const questionResults = yield* Effect.forEach(wire.unresolvedQuestions, (item, index) =>
    Effect.either(
      normalizeQuotedStatement({
        ...statementIndexes,
        field: `unresolvedQuestions.${index}`,
        messageText,
        statement: item,
      }),
    ),
  );
  const ownershipResults = yield* Effect.forEach(wire.actionItems, (item, index) =>
    Effect.either(
      validateActionOwnership({
        actionItem: item,
        members,
        field: `actionItems.${index}`,
        messages,
        messageIds,
        messageText,
      }),
    ),
  );
  const reviewTriggerResults = yield* Effect.forEach(wire.reviewTriggers, (item, index) =>
    Effect.either(
      validateReviewTrigger({
        field: `reviewTriggers.${index}`,
        messageIds,
        messageText,
        reviewTrigger: item,
      }),
    ),
  );
  const dispositionResults = yield* Effect.forEach(wire.options, (option, index) =>
    Effect.either(
      validateSources({
        messageIds,
        field: `options.${index}.dispositionSources`,
        sourceMessageIds: Array.map(option.dispositionSources, (source) => source.messageId),
      }).pipe(
        Effect.zipRight(
          validateSourceQuotes({
            field: `options.${index}.dispositionSources`,
            messageText,
            sources: option.dispositionSources,
          }),
        ),
      ),
    ),
  );

  const entitySourceResults = yield* Effect.forEach(wire.entities, (item, index) =>
    Effect.either(
      validateSources({
        messageIds,
        field: `entities.${index}.sources`,
        sourceMessageIds: Array.map(item.sources, (source) => source.messageId),
      }).pipe(
        Effect.zipRight(
          validateSourceQuotes({
            field: `entities.${index}.sources`,
            messageText,
            sources: item.sources,
          }),
        ),
      ),
    ),
  );

  const storedGoalIds = assignStoredIds(wire.goals);
  const storedEvidenceIds = assignStoredIds(wire.evidence);
  const decision = Either.getOrElse(decisionResult, () => wire.decision);

  const normalized = {
    outcome: "decided" as const,
    decision: {
      ...decision,
      id: createId(),
      evidenceIds: storedIdRefs(storedEvidenceIds, decision.evidenceIds),
      goalIds: storedIdRefs(storedGoalIds, decision.goalIds),
    },
    goals: withStoredIds(storedGoalIds, withFallback(wire.goals, goalResults)),
    entities: withStoredIds(assignStoredIds(wire.entities), wire.entities),
    evidence: withStoredIds(storedEvidenceIds, withFallback(wire.evidence, evidenceResults)),
    options: Array.map(
      withStoredIds(assignStoredIds(wire.options), withFallback(wire.options, optionResults)),
      (option) => ({
        ...option,
        reasonEvidenceIds: storedIdRefs(storedEvidenceIds, option.reasonEvidenceIds),
      }),
    ),
    actionItems: Array.map(normalizeActionItems(wire.actionItems), (item) => ({
      ...item,
      id: createId(),
    })),
    reviewTriggers: Array.map(wire.reviewTriggers, (item) => ({ ...item, id: createId() })),
    unresolvedQuestions: withStoredIds(
      assignStoredIds(wire.unresolvedQuestions),
      withFallback(wire.unresolvedQuestions, questionResults),
    ),
  };
  const extraction = {
    schemaVersion: "1" as const,
    members: conversation.members,
    ...normalized,
    relatedMembers: deriveRelatedMembers(conversation.members, normalized),
  } satisfies DecisionExtraction;

  const groundingResults: readonly Either.Either<unknown, GroundingError>[] = [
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
  ];
  const groundingIssues = pipe(
    groundingResults,
    Array.filterMap(Either.getLeft),
    Array.map(issueLine),
  );
  const issues = Array.dedupe([
    ...groundingIssues,
    ...Array.map(decidedExtractionInvariants(extraction), invariantLine),
  ]);

  if (Array.isNonEmptyReadonlyArray(issues)) {
    return yield* new DecisionExtractionValidationError({ issues });
  }

  return extraction;
});
