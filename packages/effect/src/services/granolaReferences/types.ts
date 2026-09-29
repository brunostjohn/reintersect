import type { Duration } from "effect";
import type {
  GranolaReferenceDetails,
  GranolaReferenceTarget,
} from "#schema/externalReferences/granola";

export interface ResolveGranolaReferenceOptions {
  readonly budget?: Duration.DurationInput;
  readonly orgId: string;
  readonly target: GranolaReferenceTarget;
}

export interface ResolvedGranolaReference {
  readonly details: GranolaReferenceDetails;
  readonly target: GranolaReferenceTarget;
}

export interface ReadGranolaMaterialOptions {
  readonly orgId: string;
  readonly target: GranolaReferenceTarget;
}

export interface LoadGranolaNoteOptions {
  readonly orgId: string;
  readonly target: GranolaReferenceTarget;
  readonly withTranscript: boolean;
}
