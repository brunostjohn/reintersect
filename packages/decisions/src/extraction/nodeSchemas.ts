import { Schema } from "effect";
import {
  IdentifierSchema,
  ReferenceIdentifierSchema,
  ShortTextSchema,
} from "#shared/schemaPrimitives";
import {
  AlternativeDispositionSchema,
  ContributionKindSchema,
  DecisionCategorySchema,
  DecisionOptionDispositionSchema,
  EntityKindSchema,
  EvidenceKindSchema,
  ImpactDomainSchema,
  OwnershipSourceRoleSchema,
} from "./literalSchemas";

export const SOURCE_QUOTE_MAX_LENGTH = 400;

const SourceQuoteSchema = Schema.String.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(SOURCE_QUOTE_MAX_LENGTH),
);

export const DecisionMessageSourceSchema = Schema.Struct({
  messageId: IdentifierSchema,
  quote: Schema.NullOr(SourceQuoteSchema),
});

export const DecisionResourceSourceSchema = Schema.Struct({
  referenceId: ReferenceIdentifierSchema,
  partId: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(200)),
  quote: SourceQuoteSchema,
});

export const DecisionSourceSchema = Schema.Union(
  DecisionMessageSourceSchema,
  DecisionResourceSourceSchema,
);

const DecisionSourcesSchema = Schema.Array(DecisionSourceSchema).pipe(
  Schema.minItems(1),
  Schema.maxItems(50),
);

const contributorsSchema = <Kind extends string>(kind: Schema.Schema<Kind>) =>
  Schema.Array(
    Schema.Struct({
      memberId: IdentifierSchema,
      kind,
    }),
  ).pipe(Schema.maxItems(4));

const QuestionContributorsSchema = contributorsSchema(ContributionKindSchema);
const EvidenceContributorsSchema = contributorsSchema(
  Schema.Literal("reported", "raised", "clarified"),
);
const ChoiceContributorsSchema = contributorsSchema(
  Schema.Literal("proposed", "clarified", "raised"),
);

const QuotedStatementBaseWireSchema = Schema.Struct({
  statement: ShortTextSchema,
  sources: DecisionSourcesSchema,
});

export const IdentifiedDecisionStatementWireSchema = Schema.extend(
  QuotedStatementBaseWireSchema,
  Schema.Struct({ id: IdentifierSchema, contributors: QuestionContributorsSchema }),
);

export const DecisionEvidenceWireSchema = Schema.extend(
  QuotedStatementBaseWireSchema,
  Schema.Struct({
    id: IdentifierSchema,
    kind: EvidenceKindSchema,
    contributors: EvidenceContributorsSchema,
  }),
);

export const DecisionEntityWireSchema = Schema.Struct({
  id: IdentifierSchema,
  name: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(200)),
  kind: EntityKindSchema,
  sources: DecisionSourcesSchema,
});

export const DecisionGoalWireSchema = Schema.extend(
  QuotedStatementBaseWireSchema,
  Schema.Struct({
    id: IdentifierSchema,
    contributors: QuestionContributorsSchema,
    successCriteria: Schema.NullOr(ShortTextSchema),
    successCriteriaSources: Schema.NullOr(DecisionSourcesSchema),
  }),
);

const DecisionOptionBaseWireSchema = Schema.extend(
  QuotedStatementBaseWireSchema,
  Schema.Struct({ id: IdentifierSchema, contributors: ChoiceContributorsSchema }),
);

const DecisionReasonEvidenceIdsSchema = Schema.Array(IdentifierSchema).pipe(Schema.maxItems(6));

const ChosenDecisionOptionWireSchema = Schema.extend(
  DecisionOptionBaseWireSchema,
  Schema.Struct({ disposition: Schema.Literal("chosen") }),
);

const AlternativeDecisionOptionWireSchema = Schema.extend(
  DecisionOptionBaseWireSchema,
  Schema.Struct({
    disposition: AlternativeDispositionSchema,
    reasonEvidenceIds: DecisionReasonEvidenceIdsSchema,
    dispositionReason: Schema.NullOr(ShortTextSchema),
    dispositionSources: Schema.Array(DecisionSourceSchema).pipe(Schema.maxItems(10)),
  }),
);

export const DecisionOptionWireSchema = Schema.Union(
  ChosenDecisionOptionWireSchema,
  AlternativeDecisionOptionWireSchema,
).annotations({ parseOptions: { onExcessProperty: "error" } });

const DecisionOptionModelWireSchema = Schema.extend(
  DecisionOptionBaseWireSchema,
  Schema.Struct({
    disposition: DecisionOptionDispositionSchema,
    reasonEvidenceIds: DecisionReasonEvidenceIdsSchema,
    dispositionReason: Schema.NullOr(ShortTextSchema),
    dispositionSources: Schema.Array(DecisionSourceSchema).pipe(Schema.maxItems(10)),
  }),
);

export const DecisionOptionModelResponseSchema = Schema.transform(
  DecisionOptionModelWireSchema,
  DecisionOptionWireSchema,
  {
    strict: true,
    decode: (option) =>
      option.disposition === "chosen"
        ? {
            id: option.id,
            statement: option.statement,
            sources: option.sources,
            contributors: option.contributors,
            disposition: option.disposition,
          }
        : option,
    encode: (option) =>
      option.disposition === "chosen"
        ? {
            ...option,
            reasonEvidenceIds: [],
            dispositionReason: null,
            dispositionSources: [],
          }
        : option,
  },
);

export const DecisionChoiceWireSchema = Schema.extend(
  QuotedStatementBaseWireSchema,
  Schema.Struct({
    contributors: ChoiceContributorsSchema,
    category: DecisionCategorySchema,
    impactDomains: Schema.Array(ImpactDomainSchema).pipe(Schema.maxItems(4)),
    evidenceIds: Schema.Array(IdentifierSchema).pipe(Schema.maxItems(8)),
    goalIds: Schema.Array(IdentifierSchema).pipe(Schema.maxItems(3)),
  }),
);

const OwnershipSourceSchema = Schema.extend(
  DecisionMessageSourceSchema,
  Schema.Struct({ role: OwnershipSourceRoleSchema }),
);

export const ActionItemWireSchema = Schema.Struct({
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

export const ReviewTriggerWireSchema = Schema.Struct({
  kind: Schema.Literal("date", "condition", "manual"),
  statement: ShortTextSchema,
  sources: DecisionSourcesSchema,
});

export type DecisionSource = typeof DecisionSourceSchema.Type;
export type DecisionMessageSource = typeof DecisionMessageSourceSchema.Type;
export type DecisionResourceSource = typeof DecisionResourceSourceSchema.Type;
export type DecisionEntity = typeof DecisionEntityWireSchema.Type;
