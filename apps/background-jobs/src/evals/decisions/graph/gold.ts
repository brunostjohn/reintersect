import { ENTITY_KINDS, EVIDENCE_KINDS } from "@reintersect/decisions";
import { Schema } from "effect";

const GoldKeySchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(60));
const GoldStatementTextSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(600));
const GoldSourcesSchema = Schema.Array(Schema.String.pipe(Schema.nonEmptyString())).pipe(
  Schema.minItems(1),
);

export const GoldResourceSourceSchema = Schema.Struct({
  referenceId: Schema.String.pipe(Schema.nonEmptyString()),
  partId: Schema.String.pipe(Schema.nonEmptyString()),
});

export type GoldResourceSource = typeof GoldResourceSourceSchema.Type;

const GoldAttributionSchema = Schema.Struct({
  sourceMessageIds: Schema.Array(Schema.String.pipe(Schema.nonEmptyString())),
  resourceSources: Schema.optional(Schema.Array(GoldResourceSourceSchema)),
}).pipe(
  Schema.filter(
    ({ sourceMessageIds, resourceSources }) =>
      sourceMessageIds.length + (resourceSources?.length ?? 0) > 0 ||
      "Gold nodes require a message or resource source",
  ),
);

const GoldContributorsSchema = Schema.optionalWith(Schema.Array(Schema.String), {
  default: () => [],
});

const GoldStatementSchema = Schema.extend(
  GoldAttributionSchema,
  Schema.Struct({
    key: GoldKeySchema,
    statement: GoldStatementTextSchema,
    contributorMemberIds: GoldContributorsSchema,
  }),
);

const GoldGoalSchema = Schema.extend(
  GoldStatementSchema,
  Schema.Struct({ successCriteria: Schema.NullOr(GoldStatementTextSchema) }),
);

const GoldEvidenceSchema = Schema.extend(
  GoldStatementSchema,
  Schema.Struct({
    kind: Schema.optionalWith(Schema.NullOr(Schema.Literal(...EVIDENCE_KINDS)), {
      default: () => null,
    }),
  }),
);

const GoldEntitySchema = Schema.extend(
  GoldAttributionSchema,
  Schema.Struct({
    key: GoldKeySchema,
    name: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(200)),
    kind: Schema.optionalWith(Schema.NullOr(Schema.Literal(...ENTITY_KINDS)), {
      default: () => null,
    }),
  }),
);

const GoldOptionSchema = Schema.extend(
  GoldStatementSchema,
  Schema.Struct({
    disposition: Schema.Literal("chosen", "rejected", "superseded", "deferred"),
    reasonEvidenceKeys: Schema.Array(GoldKeySchema),
  }),
);

const GoldActionItemSchema = Schema.Struct({
  key: GoldKeySchema,
  statement: GoldStatementTextSchema,
  ownerMemberId: Schema.String.pipe(Schema.nonEmptyString()),
  ownershipKind: Schema.Literal("self_committed", "directly_assigned", "requested_and_accepted"),
  dueText: Schema.NullOr(Schema.String),
  ownershipSourceMessageIds: GoldSourcesSchema,
});

const GoldReviewTriggerSchema = Schema.extend(
  GoldAttributionSchema,
  Schema.Struct({
    key: GoldKeySchema,
    statement: GoldStatementTextSchema,
    kind: Schema.Literal("date", "condition", "manual"),
  }),
);

const GoldDecisionSchema = Schema.extend(
  GoldAttributionSchema,
  Schema.Struct({
    statement: GoldStatementTextSchema,
    contributorMemberIds: GoldContributorsSchema,
    evidenceKeys: Schema.Array(GoldKeySchema),
    goalKeys: Schema.optionalWith(Schema.Array(GoldKeySchema), { default: () => [] }),
  }),
);

export const GoldDecisionGraphSchema = Schema.Struct({
  decision: GoldDecisionSchema,
  goals: Schema.optionalWith(Schema.Array(GoldGoalSchema), { default: () => [] }),
  entities: Schema.optionalWith(Schema.Array(GoldEntitySchema), { default: () => [] }),
  evidence: Schema.Array(GoldEvidenceSchema),
  options: Schema.Array(GoldOptionSchema),
  actionItems: Schema.Array(GoldActionItemSchema),
  reviewTriggers: Schema.Array(GoldReviewTriggerSchema),
  unresolvedQuestions: Schema.Array(GoldStatementSchema),
});

export type GoldDecisionGraph = typeof GoldDecisionGraphSchema.Type;
export type GoldStatement = typeof GoldStatementSchema.Type;
export type GoldOption = typeof GoldOptionSchema.Type;
export type GoldActionItem = typeof GoldActionItemSchema.Type;

const GraphNodeMatchSchema = Schema.Struct({
  goldKey: GoldKeySchema,
  predictedId: Schema.String.pipe(Schema.nonEmptyString()),
});

export const GraphMatchResponseSchema = Schema.Struct({
  decisionEquivalent: Schema.Boolean,
  goals: Schema.Array(GraphNodeMatchSchema),
  entities: Schema.Array(GraphNodeMatchSchema),
  evidence: Schema.Array(GraphNodeMatchSchema),
  options: Schema.Array(GraphNodeMatchSchema),
  actionItems: Schema.Array(GraphNodeMatchSchema),
  reviewTriggers: Schema.Array(GraphNodeMatchSchema),
  unresolvedQuestions: Schema.Array(GraphNodeMatchSchema),
});

export type GraphNodeMatch = typeof GraphNodeMatchSchema.Type;
export type GraphMatchResponse = typeof GraphMatchResponseSchema.Type;
