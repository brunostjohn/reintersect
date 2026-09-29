import type { HandleRegistry } from "@reintersect/effect/utils/handleRegistry";
import type { HashSet } from "effect";
import type { EntityLookup } from "#conversation/types";
import type {
  DecidedDecisionExtraction,
  DecisionComposition,
  DecisionMember,
  DecisionObjectReference,
  DecisionSource,
} from "#schemas";
import type { DecisionCompositionProjection } from "./projection";
import { Schema } from "effect";
import { DecisionCompositionSchema, DecisionEvidenceRefSchema } from "#composition/schemas";

export const DecisionRefKeySchema = Schema.String.pipe(
  Schema.filter((value) => {
    const separator = value.indexOf(":");

    return (
      separator > 0 &&
      Schema.is(DecisionEvidenceRefSchema)({
        type: value.slice(0, separator),
        id: value.slice(separator + 1),
      })
    );
  }),
  Schema.brand("DecisionRefKey"),
);

const ValidatedDecisionCompositionSchema = DecisionCompositionSchema.pipe(
  Schema.brand("ValidatedDecisionComposition"),
);

export type DecisionRefKey = typeof DecisionRefKeySchema.Type;
export type ValidatedDecisionComposition = typeof ValidatedDecisionCompositionSchema.Type;

interface DecisionGraphNodeValues {
  readonly decision: DecidedDecisionExtraction["decision"];
  readonly goal: DecidedDecisionExtraction["goals"][number];
  readonly evidence: DecidedDecisionExtraction["evidence"][number];
  readonly option: DecidedDecisionExtraction["options"][number];
  readonly unresolved_question: DecidedDecisionExtraction["unresolvedQuestions"][number];
}

export type DecisionGraphNode = {
  readonly [Type in keyof DecisionGraphNodeValues]: {
    readonly id: string;
    readonly type: Type;
    readonly value: DecisionGraphNodeValues[Type];
  };
}[keyof DecisionGraphNodeValues];

export interface DecisionGraphSourceGroup {
  readonly field: "sources" | "successCriteriaSources" | "dispositionSources";
  readonly sources: readonly DecisionSource[];
}

export interface DecisionGraphIndex {
  readonly nodes: EntityLookup<DecisionRefKey, DecisionGraphNode>;
  readonly members: EntityLookup<string, DecisionMember>;
  readonly goals: EntityLookup<string, DecidedDecisionExtraction["goals"][number]>;
  readonly evidence: EntityLookup<string, DecidedDecisionExtraction["evidence"][number]>;
}

export type CompositionHandleKind = keyof DecisionGraphNodeValues | "member" | "reference";

export type CompositionHandleResolution =
  | { readonly persistentId: string }
  | {
      readonly reference: DecisionObjectReference;
    };

export class CompositionMemberNotRegisteredError extends Schema.TaggedError<CompositionMemberNotRegisteredError>()(
  "CompositionMemberNotRegisteredError",
  { memberId: Schema.String },
) {}

export type CompositionHandleRegistry = HandleRegistry<
  CompositionHandleKind,
  CompositionHandleResolution
>;

export interface PreparedDecisionComposition {
  readonly extraction: DecidedDecisionExtraction;
  readonly graph: DecisionGraphIndex;
  readonly handles: CompositionHandleRegistry;
  readonly projection: DecisionCompositionProjection;
  readonly references: EntityLookup<string, DecisionObjectReference>;
}

export interface DecisionCompositionQuantitativeDiagnostics {
  readonly claims: number;
  readonly contradicted: number;
  readonly inconclusive: number;
  readonly supported: number;
}

export interface QuantitativeFact {
  readonly context: HashSet.HashSet<string>;
  readonly unit: string | null;
  readonly value: string;
}

export type QuantitativeClaimStatus = "supported" | "contradicted" | "inconclusive";

export const brandValidatedDecisionComposition = (composition: DecisionComposition) =>
  ValidatedDecisionCompositionSchema.make(composition, { disableValidation: true });
