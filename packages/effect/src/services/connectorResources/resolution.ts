import type {
  ExternalReferenceDetails,
  ExternalReferenceError,
  ExternalReferenceTarget,
} from "#schema/externalReferences/index";
import { Match } from "effect";

export interface ResolvedExternalReference {
  readonly details: ExternalReferenceDetails;
  readonly target: ExternalReferenceTarget;
}

export type ConnectorResourceResolution =
  | { readonly _tag: "synced"; readonly reference: ResolvedExternalReference }
  | { readonly _tag: "gone" }
  | { readonly _tag: "deferred"; readonly retryAt: number }
  | { readonly _tag: "unauthenticated" }
  | { readonly _tag: "failed" };

const GONE: ConnectorResourceResolution = { _tag: "gone" };

const UNAUTHENTICATED: ConnectorResourceResolution = { _tag: "unauthenticated" };

const FAILED: ConnectorResourceResolution = { _tag: "failed" };

export const resolutionOfReferenceError = (
  error: typeof ExternalReferenceError.Type,
): ConnectorResourceResolution =>
  Match.value(error).pipe(
    Match.tagsExhaustive({
      ExternalReferenceNotFound: () => GONE,
      ExternalReferenceDisconnected: () => UNAUTHENTICATED,
      LinearAccountRequired: () => UNAUTHENTICATED,
      LinearAccountWorkspaceMismatch: () => UNAUTHENTICATED,
      ExternalReferenceRateLimited: ({ retryAt }): ConnectorResourceResolution => ({
        _tag: "deferred",
        retryAt,
      }),
      ExternalReferenceInvalidTarget: () => FAILED,
      ExternalReferenceUnavailable: () => FAILED,
      ExternalReferenceWorkspaceMismatch: () => FAILED,
    }),
  );
