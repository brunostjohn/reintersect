import type { ActivitySession } from "@reintersect/database";
import type {
  ReintersectAgentReferenceTarget,
  ReintersectCallReferenceTarget,
  ReintersectDecisionReferenceTarget,
  ReintersectMessageReferenceTarget,
  ReintersectPostReferenceTarget,
  ReintersectReferenceTarget,
} from "#schema/externalReferences/reintersect";

export interface ReferenceDocumentTextService {
  readonly titleText: (document: unknown) => string;
}

export interface ResolveReintersectReferenceOptions {
  readonly orgId: string;
  readonly target: ReintersectReferenceTarget;
  readonly session?: ActivitySession;
}

export interface ResolveReintersectKindOptions<Target> {
  readonly orgId: string;
  readonly target: Target;
  readonly session: ActivitySession | undefined;
}

export type ReintersectPostTarget = typeof ReintersectPostReferenceTarget.Type;

export type ReintersectMessageTarget = typeof ReintersectMessageReferenceTarget.Type;

export type ReintersectDecisionTarget = typeof ReintersectDecisionReferenceTarget.Type;

export type ReintersectAgentTarget = typeof ReintersectAgentReferenceTarget.Type;

export type ReintersectCallTarget = typeof ReintersectCallReferenceTarget.Type;

export interface ReintersectReferenceMember {
  readonly id: string;
  readonly user: {
    readonly name: string;
    readonly firstName: string | null;
    readonly lastName: string | null;
  };
}
