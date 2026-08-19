import { Schema } from "effect";
import { invariantFilter } from "#shared/schemaPrimitives";
import { decidedExtractionInvariants } from "./invariants";
import {
  DecidedDecisionExtractionFieldsSchema,
  InsufficientDecisionExtractionWireSchema,
} from "./schemas";

export const DecisionExtractionSchema = Schema.Union(
  DecidedDecisionExtractionFieldsSchema.pipe(
    Schema.filter(invariantFilter(decidedExtractionInvariants)),
  ),
  Schema.extend(
    InsufficientDecisionExtractionWireSchema,
    Schema.Struct({ schemaVersion: Schema.Literal("1") }),
  ),
);

export type DecisionExtraction = typeof DecisionExtractionSchema.Type;
export type DecidedDecisionExtraction = Extract<DecisionExtraction, { outcome: "decided" }>;
