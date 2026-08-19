import { Schema } from "effect";
import { conversationInvariants } from "./conversationInvariants";
import { decidedExtractionInvariants } from "./extractionInvariants";
import { TimestampSchema } from "./timestamp";

const invariantFilter =
  <A>(invariants: (value: A) => ReadonlyArray<Schema.FilterIssue>) =>
  (value: A) => {
    const issues = invariants(value);

    return issues.length === 0 ? undefined : issues;
  };

const IdentifierSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(240));
const ShortTextSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(600));
const NarrativeTextSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(4000));
const ConversationTextSchema = Schema.String.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(150_000),
);
const SourceMessageIdsSchema = Schema.Array(IdentifierSchema).pipe(
  Schema.minItems(1),
  Schema.maxItems(50),
);

export const DecisionMemberSchema = Schema.Struct({
  memberId: IdentifierSchema,
  displayName: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(200)),
  firstName: Schema.optional(Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(200))),
});

export const DecisionContentSegmentSchema = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("text"),
    text: ConversationTextSchema,
  }),
  Schema.Struct({
    type: Schema.Literal("personMention"),
    memberId: IdentifierSchema,
  }),
);

export const DecisionMessageSchema = Schema.Struct({
  messageId: IdentifierSchema,
  kind: Schema.Literal("post", "reply"),
  authorMemberId: IdentifierSchema,
  parentMessageId: Schema.NullOr(IdentifierSchema),
  createdAt: TimestampSchema,
  content: Schema.Array(DecisionContentSegmentSchema).pipe(Schema.minItems(1)),
});

export const DecisionResolutionContextSchema = Schema.Struct({
  resolverMemberId: Schema.NullOr(IdentifierSchema),
  mode: Schema.Literal("resolve", "reply_and_resolve"),
});

const DecisionConversationFieldsSchema = Schema.Struct({
  schemaVersion: Schema.Literal("1"),
  conversationId: IdentifierSchema,
  referenceTime: TimestampSchema,
  timezone: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(100)),
  anchorMessageId: Schema.NullOr(IdentifierSchema),
  resolution: Schema.optional(DecisionResolutionContextSchema),
  title: Schema.Array(DecisionContentSegmentSchema).pipe(Schema.minItems(1)),
  members: Schema.Array(DecisionMemberSchema).pipe(Schema.minItems(1)),
  messages: Schema.Array(DecisionMessageSchema).pipe(Schema.minItems(1)),
});

export const DecisionConversationSchema = DecisionConversationFieldsSchema.pipe(
  Schema.filter(invariantFilter(conversationInvariants)),
);

export const CONTRIBUTION_KINDS = ["reported", "proposed", "raised", "clarified"] as const;

const contributorsSchema = <const Kinds extends readonly [string, ...string[]]>(kinds: Kinds) =>
  Schema.Array(Schema.Struct({ memberId: IdentifierSchema, kind: Schema.Literal(...kinds) })).pipe(
    Schema.maxItems(4),
  );

const QuestionContributorsSchema = contributorsSchema(CONTRIBUTION_KINDS);
const EvidenceContributorsSchema = contributorsSchema(["reported", "raised", "clarified"]);
const ChoiceContributorsSchema = contributorsSchema(["proposed", "clarified", "raised"]);

export const SOURCE_QUOTE_MAX_LENGTH = 400;

const DecisionSourceSchema = Schema.Struct({
  messageId: IdentifierSchema,
  quote: Schema.NullOr(
    Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(SOURCE_QUOTE_MAX_LENGTH)),
  ),
});

const DecisionSourcesSchema = Schema.Array(DecisionSourceSchema).pipe(
  Schema.minItems(1),
  Schema.maxItems(50),
);

const QuotedStatementBaseWireSchema = Schema.Struct({
  statement: ShortTextSchema,
  sources: DecisionSourcesSchema,
});

const IdentifiedDecisionStatementWireSchema = Schema.extend(
  QuotedStatementBaseWireSchema,
  Schema.Struct({ id: IdentifierSchema, contributors: QuestionContributorsSchema }),
);

export const EVIDENCE_KINDS = [
  "observation",
  "metric",
  "incident",
  "causal_claim",
  "requirement",
  "risk",
  "tradeoff",
  "assumption",
] as const;

const DecisionEvidenceWireSchema = Schema.extend(
  QuotedStatementBaseWireSchema,
  Schema.Struct({
    id: IdentifierSchema,
    kind: Schema.Literal(...EVIDENCE_KINDS),
    contributors: EvidenceContributorsSchema,
  }),
);

export const ENTITY_KINDS = ["system", "team", "customer", "vendor", "other"] as const;

export const DECISION_CATEGORIES = [
  "architecture",
  "product",
  "process",
  "policy",
  "vendor",
] as const;

export const IMPACT_DOMAINS = [
  "end_user",
  "developer_experience",
  "operations",
  "legal_compliance",
  "security",
  "finance",
  "support",
] as const;

const DecisionEntityWireSchema = Schema.Struct({
  id: IdentifierSchema,
  name: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(200)),
  kind: Schema.Literal(...ENTITY_KINDS),
  sources: DecisionSourcesSchema,
});

const DecisionGoalWireSchema = Schema.extend(
  QuotedStatementBaseWireSchema,
  Schema.Struct({
    id: IdentifierSchema,
    contributors: QuestionContributorsSchema,
    successCriteria: Schema.NullOr(ShortTextSchema),
    successCriteriaSources: Schema.NullOr(DecisionSourcesSchema),
  }),
);

export const AlternativeDispositionSchema = Schema.Literal("rejected", "superseded", "deferred");
export const DecisionOptionDispositionSchema = Schema.Literal(
  "chosen",
  ...AlternativeDispositionSchema.literals,
);

const DecisionOptionWireSchema = Schema.extend(
  QuotedStatementBaseWireSchema,
  Schema.Struct({
    id: IdentifierSchema,
    disposition: DecisionOptionDispositionSchema,
    contributors: ChoiceContributorsSchema,
    dispositionReason: Schema.NullOr(ShortTextSchema),
    dispositionSources: Schema.Array(DecisionSourceSchema).pipe(Schema.maxItems(10)),
    reasonEvidenceIds: Schema.Array(IdentifierSchema).pipe(Schema.maxItems(6)),
  }),
);

const DecisionChoiceWireSchema = Schema.extend(
  QuotedStatementBaseWireSchema,
  Schema.Struct({
    contributors: ChoiceContributorsSchema,
    category: Schema.Literal(...DECISION_CATEGORIES),
    impactDomains: Schema.Array(Schema.Literal(...IMPACT_DOMAINS)).pipe(Schema.maxItems(4)),
    evidenceIds: Schema.Array(IdentifierSchema).pipe(Schema.maxItems(8)),
    goalIds: Schema.Array(IdentifierSchema).pipe(Schema.maxItems(3)),
  }),
);

export const OWNERSHIP_SOURCE_ROLES = [
  "commitment",
  "assignment",
  "request",
  "acceptance",
  "confirmation",
] as const;

const OwnershipSourceSchema = Schema.Struct({
  messageId: IdentifierSchema,
  quote: Schema.NullOr(
    Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(SOURCE_QUOTE_MAX_LENGTH)),
  ),
  role: Schema.Literal(...OWNERSHIP_SOURCE_ROLES),
});

const ActionItemWireSchema = Schema.Struct({
  statement: ShortTextSchema,
  ownerMemberId: IdentifierSchema,
  ownershipKind: Schema.Literal("self_committed", "directly_assigned", "requested_and_accepted"),
  assignedByMemberId: Schema.NullOr(IdentifierSchema),
  dueText: Schema.NullOr(ShortTextSchema),
  ownershipSources: Schema.Array(OwnershipSourceSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(10),
  ),
});

const ReviewTriggerWireSchema = Schema.Struct({
  kind: Schema.Literal("date", "condition", "manual"),
  statement: ShortTextSchema,
  sources: DecisionSourcesSchema,
});

const RelatedMemberWireSchema = Schema.Struct({
  memberId: IdentifierSchema,
  role: Schema.Literal("action_owner", "contributor"),
  sourceMessageIds: SourceMessageIdsSchema,
});

const DecisionEntitiesSchema = Schema.Array(DecisionEntityWireSchema);
const DecisionEvidenceSchema = Schema.Array(DecisionEvidenceWireSchema);
const DecisionGoalsSchema = Schema.Array(DecisionGoalWireSchema);
const DecisionOptionsSchema = Schema.Array(DecisionOptionWireSchema);
const DecisionUnresolvedQuestionsSchema = Schema.Array(IdentifiedDecisionStatementWireSchema);

const DecidedDecisionExtractionWireSchema = Schema.Struct({
  outcome: Schema.Literal("decided"),
  decision: DecisionChoiceWireSchema,
  goals: DecisionGoalsSchema.pipe(Schema.maxItems(4)),
  entities: DecisionEntitiesSchema.pipe(Schema.maxItems(12)),
  evidence: DecisionEvidenceSchema.pipe(Schema.maxItems(10)),
  options: DecisionOptionsSchema.pipe(Schema.maxItems(4)),
  actionItems: Schema.Array(ActionItemWireSchema).pipe(Schema.maxItems(10)),
  reviewTriggers: Schema.Array(ReviewTriggerWireSchema).pipe(Schema.maxItems(5)),
  unresolvedQuestions: DecisionUnresolvedQuestionsSchema.pipe(Schema.maxItems(5)),
});

const InsufficientDecisionExtractionWireSchema = Schema.Struct({
  outcome: Schema.Literal("insufficient"),
  reason: ShortTextSchema,
});

export const DecisionExtractionWireSchema = Schema.Union(
  DecidedDecisionExtractionWireSchema,
  InsufficientDecisionExtractionWireSchema,
).annotations({ identifier: "DecisionExtraction" });

export const DecisionExtractionModelResponseSchema = Schema.Struct({
  extraction: DecisionExtractionWireSchema,
});

const IdentifiedDecisionStatementSchema = Schema.extend(
  DecisionChoiceWireSchema,
  Schema.Struct({ id: IdentifierSchema }),
);
const IdentifiedActionItemSchema = Schema.extend(
  ActionItemWireSchema,
  Schema.Struct({ id: IdentifierSchema }),
);
const IdentifiedReviewTriggerSchema = Schema.extend(
  ReviewTriggerWireSchema,
  Schema.Struct({ id: IdentifierSchema }),
);

const DecidedDecisionExtractionFieldsSchema = Schema.Struct({
  schemaVersion: Schema.Literal("1"),
  outcome: Schema.Literal("decided"),
  members: Schema.Array(DecisionMemberSchema).pipe(Schema.minItems(1)),
  decision: IdentifiedDecisionStatementSchema,
  goals: DecisionGoalsSchema,
  entities: DecisionEntitiesSchema,
  evidence: DecisionEvidenceSchema,
  options: DecisionOptionsSchema,
  actionItems: Schema.Array(IdentifiedActionItemSchema),
  reviewTriggers: Schema.Array(IdentifiedReviewTriggerSchema),
  unresolvedQuestions: DecisionUnresolvedQuestionsSchema,
  relatedMembers: Schema.Array(RelatedMemberWireSchema),
});

export const DecisionExtractionSchema = Schema.Union(
  DecidedDecisionExtractionFieldsSchema.pipe(
    Schema.filter(invariantFilter(decidedExtractionInvariants)),
  ),
  Schema.extend(
    InsufficientDecisionExtractionWireSchema,
    Schema.Struct({ schemaVersion: Schema.Literal("1") }),
  ),
);

export const EVIDENCE_REF_TYPES = [
  "decision",
  "goal",
  "evidence",
  "option",
  "unresolved_question",
] as const;

export const DecisionEvidenceRefSchema = Schema.Struct({
  type: Schema.Literal(...EVIDENCE_REF_TYPES),
  id: IdentifierSchema,
});

export const DecisionCompositionSegmentSchema = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("text"),
    text: NarrativeTextSchema,
    evidence: Schema.Array(DecisionEvidenceRefSchema).pipe(Schema.maxItems(8)),
  }),
  Schema.Struct({
    type: Schema.Literal("member"),
    memberId: IdentifierSchema,
  }),
);

const DecisionContextSectionSchema = Schema.Struct({
  title: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(80)),
  content: Schema.Array(DecisionCompositionSegmentSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(20),
  ),
});

export const COMPOSITION_TITLE_MAX_LENGTH = 120;

export const DecisionCompositionWireSchema = Schema.Struct({
  title: Schema.String.pipe(
    Schema.nonEmptyString(),
    Schema.maxLength(COMPOSITION_TITLE_MAX_LENGTH),
  ),
  summary: Schema.Array(DecisionCompositionSegmentSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(20),
  ),
  context: Schema.Array(DecisionContextSectionSchema).pipe(Schema.maxItems(5)),
}).annotations({ identifier: "DecisionComposition" });

export const DecisionCompositionSchema = Schema.extend(
  DecisionCompositionWireSchema,
  Schema.Struct({ schemaVersion: Schema.Literal("1") }),
);

export type DecisionMember = typeof DecisionMemberSchema.Type;
export type DecisionContentSegment = typeof DecisionContentSegmentSchema.Type;
export type DecisionMessage = typeof DecisionMessageSchema.Type;
export type DecisionConversation = typeof DecisionConversationSchema.Type;
export type DecisionConversationFields = typeof DecisionConversationFieldsSchema.Type;
export type DecisionExtractionWire = typeof DecisionExtractionWireSchema.Type;
export type DecisionExtraction = typeof DecisionExtractionSchema.Type;
export type DecidedDecisionExtraction = Extract<DecisionExtraction, { outcome: "decided" }>;
export type DecidedDecisionExtractionFields = typeof DecidedDecisionExtractionFieldsSchema.Type;
export type DecisionCompositionWire = typeof DecisionCompositionWireSchema.Type;
export type DecisionComposition = typeof DecisionCompositionSchema.Type;
export type DecisionCompositionSegment = typeof DecisionCompositionSegmentSchema.Type;
export type DecisionEvidenceRef = typeof DecisionEvidenceRefSchema.Type;
export type DecisionSource = typeof DecisionSourceSchema.Type;
export type DecisionEntity = typeof DecisionEntityWireSchema.Type;
export type AlternativeDisposition = typeof AlternativeDispositionSchema.Type;
