import { Schema } from "effect";

export const ContributionKindSchema = Schema.Literal("reported", "proposed", "raised", "clarified");
export const CONTRIBUTION_KINDS = ContributionKindSchema.literals;

export const EvidenceKindSchema = Schema.Literal(
  "observation",
  "metric",
  "incident",
  "causal_claim",
  "requirement",
  "risk",
  "tradeoff",
  "assumption",
);
export const EVIDENCE_KINDS = EvidenceKindSchema.literals;

export const EntityKindSchema = Schema.Literal("system", "team", "customer", "vendor", "other");
export const ENTITY_KINDS = EntityKindSchema.literals;

export const DecisionCategorySchema = Schema.Literal(
  "architecture",
  "product",
  "process",
  "policy",
  "vendor",
);
export const DECISION_CATEGORIES = DecisionCategorySchema.literals;

export const ImpactDomainSchema = Schema.Literal(
  "end_user",
  "developer_experience",
  "operations",
  "legal_compliance",
  "security",
  "finance",
  "support",
);
export const IMPACT_DOMAINS = ImpactDomainSchema.literals;

export const AlternativeDispositionSchema = Schema.Literal("rejected", "superseded", "deferred");
export const DecisionOptionDispositionSchema = Schema.Literal(
  "chosen",
  ...AlternativeDispositionSchema.literals,
);

export type AlternativeDisposition = typeof AlternativeDispositionSchema.Type;

export const OwnershipSourceRoleSchema = Schema.Literal(
  "commitment",
  "assignment",
  "request",
  "acceptance",
  "confirmation",
);
export const OWNERSHIP_SOURCE_ROLES = OwnershipSourceRoleSchema.literals;
