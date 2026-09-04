import type { ProvenanceMarks } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { Effect, HashSet } from "effect";
import type { DecisionEvidenceRef } from "#composition/schemas";
import type { DecisionGraphIndex } from "#composition/types";
import type { EntityLookup } from "#conversation/types";
import type { DecidedDecisionExtraction, DecisionObjectReference, DecisionSource } from "#schemas";
import type { DecisionReferenceError } from "#shared/referenceValidation";
import type { DecisionValidationPath } from "#shared/types";

interface ProvenanceMarksForReferencesOptions {
  readonly path: DecisionValidationPath;
  readonly references: readonly DecisionEvidenceRef[];
}

interface ProvenanceMarksForSourcesOptions {
  readonly path: DecisionValidationPath;
  readonly sources: readonly DecisionSource[];
}

export interface ProvenanceResolver {
  readonly marksForReferences: (
    options: ProvenanceMarksForReferencesOptions,
  ) => Effect.Effect<ProvenanceMarks, DecisionReferenceError>;
  readonly marksForSources: (
    options: ProvenanceMarksForSourcesOptions,
  ) => Effect.Effect<ProvenanceMarks, DecisionReferenceError>;
}

export interface ObjectReferenceResolver {
  readonly render: (reference: DecisionObjectReference) => JSONContent;
}

export interface PreparedDecisionRender {
  readonly ambiguousMemberNames: HashSet.HashSet<string>;
  readonly extraction: DecidedDecisionExtraction;
  readonly graph: DecisionGraphIndex;
  readonly provenance: ProvenanceResolver;
  readonly referenceObjects: EntityLookup<string, DecisionObjectReference>;
  readonly referenceRenderer: ObjectReferenceResolver;
}
