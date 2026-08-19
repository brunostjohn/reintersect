import { Schema } from "effect";
import { DecisionMemberSchema } from "#conversation/schemas";
import { IdentifierSchema, ShortTextSchema } from "#shared/schemaPrimitives";
import {
  ActionItemWireSchema,
  DecisionChoiceWireSchema,
  DecisionEntityWireSchema,
  DecisionEvidenceWireSchema,
  DecisionGoalWireSchema,
  DecisionOptionModelResponseSchema,
  DecisionOptionWireSchema,
  IdentifiedDecisionStatementWireSchema,
  ReviewTriggerWireSchema,
} from "./nodeSchemas";

const SourceMessageIdsSchema = Schema.Array(IdentifierSchema).pipe(
  Schema.minItems(1),
  Schema.maxItems(50),
);
const RelatedMemberWireSchema = Schema.Struct({
  memberId: IdentifierSchema,
  role: Schema.Literal("action_owner", "contributor"),
  sourceMessageIds: SourceMessageIdsSchema,
});
const DecisionEntitiesSchema = Schema.Array(DecisionEntityWireSchema);
const DecisionEvidenceSchema = Schema.Array(DecisionEvidenceWireSchema);
const DecisionGoalsSchema = Schema.Array(DecisionGoalWireSchema);
const DecisionOptionsSchema = Schema.Array(DecisionOptionWireSchema);
const DecisionModelOptionsSchema = Schema.Array(DecisionOptionModelResponseSchema);
const DecisionUnresolvedQuestionsSchema = Schema.Array(IdentifiedDecisionStatementWireSchema);

const decidedDecisionExtractionFields = {
  outcome: Schema.Literal("decided"),
  decision: DecisionChoiceWireSchema,
  goals: DecisionGoalsSchema.pipe(Schema.maxItems(4)),
  entities: DecisionEntitiesSchema.pipe(Schema.maxItems(12)),
  evidence: DecisionEvidenceSchema.pipe(Schema.maxItems(10)),
  actionItems: Schema.Array(ActionItemWireSchema).pipe(Schema.maxItems(10)),
  reviewTriggers: Schema.Array(ReviewTriggerWireSchema).pipe(Schema.maxItems(5)),
  unresolvedQuestions: DecisionUnresolvedQuestionsSchema.pipe(Schema.maxItems(5)),
};

const DecidedDecisionExtractionWireSchema = Schema.Struct({
  ...decidedDecisionExtractionFields,
  options: DecisionOptionsSchema.pipe(Schema.maxItems(4)),
});

const DecidedDecisionExtractionModelResponseSchema = Schema.Struct({
  ...decidedDecisionExtractionFields,
  options: DecisionModelOptionsSchema.pipe(Schema.maxItems(4)),
});

export const InsufficientDecisionExtractionWireSchema = Schema.Struct({
  outcome: Schema.Literal("insufficient"),
  reason: ShortTextSchema,
});

export const DecisionExtractionWireSchema = Schema.Union(
  DecidedDecisionExtractionWireSchema,
  InsufficientDecisionExtractionWireSchema,
).annotations({ identifier: "DecisionExtraction" });

export const DecisionExtractionModelResponseSchema = Schema.Struct({
  extraction: Schema.Union(
    DecidedDecisionExtractionModelResponseSchema,
    InsufficientDecisionExtractionWireSchema,
  ).annotations({ identifier: "DecisionExtractionModelResponse" }),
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

export const DecidedDecisionExtractionFieldsSchema = Schema.Struct({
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

export type DecisionExtractionWire = typeof DecisionExtractionWireSchema.Type;
export type DecidedDecisionExtractionFields = typeof DecidedDecisionExtractionFieldsSchema.Type;
