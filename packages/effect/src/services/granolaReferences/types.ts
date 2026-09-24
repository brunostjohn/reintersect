import type {
  GranolaReferenceDetails,
  GranolaReferenceTarget,
} from "#schema/externalReferences/granola";

export interface ResolveGranolaReferenceOptions {
  readonly orgId: string;
  readonly target: GranolaReferenceTarget;
}

export interface ResolvedGranolaReference {
  readonly details: GranolaReferenceDetails;
  readonly target: GranolaReferenceTarget;
}
