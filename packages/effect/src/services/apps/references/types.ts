import type {
  ReintersectAppCompiledPattern,
  ReintersectAppGrantedResolutionSchema,
  ReintersectAppManifestReferenceSchema,
  ReintersectAppReferenceFieldsSchema,
  ReintersectAppReferenceSearchItemSchema,
} from "@reintersect/api/apps";
import type { AppDistribution, AppInstallKind } from "@reintersect/database/generatedClient";
import type { Effect } from "effect";
import type {
  IntegrationGrantedReferenceDetails,
  IntegrationReferenceAccess,
  IntegrationReferenceBlock,
  IntegrationReferenceDetails,
  IntegrationReferenceTarget,
} from "#schema/externalReferences/integration";
import type { AppDeliveryFailureCode } from "#services/apps/delivery/errors";
import type { IntegrationReferenceBlockInvalidError } from "./errors";

export type AppManifestReference = typeof ReintersectAppManifestReferenceSchema.Type;

export type AppGrantedReferenceResolution = typeof ReintersectAppGrantedResolutionSchema.Type;

export type RenderedReferenceBlock = NonNullable<AppGrantedReferenceResolution["block"]>;

export type AppReferenceSearchItem = typeof ReintersectAppReferenceSearchItemSchema.Type;

export type PushedReferenceFields = typeof ReintersectAppReferenceFieldsSchema.Type;

export type GrantedIntegrationReference = typeof IntegrationGrantedReferenceDetails.Type;

export type IntegrationReferenceWithheldAccess = Exclude<IntegrationReferenceAccess, "granted">;

export interface ReferenceInstall {
  readonly installId: string;
  readonly appId: string;
  readonly kind: AppInstallKind;
  readonly organizationId: string;
  readonly app: {
    readonly organizationId: string;
    readonly distribution: AppDistribution;
  };
  readonly verifiedDomains: ReadonlyArray<string>;
  readonly references: ReadonlyArray<AppManifestReference>;
}

export interface ReferencePatternEntry {
  readonly appId: string;
  readonly installId: string;
  readonly installKind: AppInstallKind;
  readonly kind: string;
  readonly patternId: string;
  readonly compiled: ReintersectAppCompiledPattern;
  readonly precedence: number;
}

export interface ReferenceKindScope {
  readonly appId: string;
  readonly kind: string;
}

export interface ReferenceMatch {
  readonly entry: ReferencePatternEntry;
  readonly url: string;
  readonly params: Readonly<Record<string, string>>;
}

export interface ProjectedReferenceBlock {
  readonly block: unknown;
  readonly text: string;
  readonly actionRefs: ReadonlyArray<string>;
}

export interface StaticReferenceBlock {
  readonly block: IntegrationReferenceBlock;
  readonly blockText: string;
}

export interface IntegrationReferenceBlocksService {
  readonly project: (
    tree: unknown,
  ) => Effect.Effect<ProjectedReferenceBlock, IntegrationReferenceBlockInvalidError>;
}

export interface ResolvedIntegrationReference {
  readonly details: IntegrationReferenceDetails;
  readonly target: IntegrationReferenceTarget;
  readonly installKind: AppInstallKind;
  readonly hasBlock: boolean;
}

export type IntegrationReferenceUrlOutcome =
  | { readonly _tag: "Unmatched"; readonly url: string }
  | {
      readonly _tag: "Resolved";
      readonly url: string;
      readonly reference: ResolvedIntegrationReference;
    }
  | {
      readonly _tag: "Withheld";
      readonly url: string;
      readonly match: ReferenceMatch;
      readonly access: IntegrationReferenceWithheldAccess;
    }
  | {
      readonly _tag: "Failed";
      readonly url: string;
      readonly match: ReferenceMatch;
      readonly reason: AppDeliveryFailureCode | "unavailable";
    };

export interface LoadReferenceInstallsOptions {
  readonly organizationId: string;
  readonly memberId?: string;
  readonly appId?: string;
}

export interface ResolveIntegrationReferenceUrlsOptions {
  readonly organizationId: string;
  readonly memberId?: string;
  readonly urls: ReadonlyArray<string>;
}

export interface ResolveIntegrationReferenceTargetOptions {
  readonly organizationId: string;
  readonly memberId?: string;
  readonly target: IntegrationReferenceTarget;
}

export interface SearchIntegrationReferencesOptions {
  readonly organizationId: string;
  readonly memberId: string;
  readonly appId: string;
  readonly kind: string;
  readonly query: string;
  readonly limit: number;
}

export interface RequireReferenceKindOptions {
  readonly organizationId: string;
  readonly installId: string;
  readonly appId: string;
  readonly kind: string;
}

export interface PushedReferenceDetailsOptions {
  readonly install: ReferenceInstall;
  readonly current: GrantedIntegrationReference;
  readonly fields: PushedReferenceFields;
  readonly version: number;
}

export interface IntegrationReferenceOccurrence {
  readonly externalRef: string;
  readonly replyId: string | null;
}

interface IntegrationReferenceEventsBase {
  readonly organizationId: string;
  readonly created: ReadonlyArray<IntegrationReferenceOccurrence>;
  readonly removed: ReadonlyArray<IntegrationReferenceOccurrence>;
}

export type EnqueueIntegrationReferenceEventsOptions =
  | (IntegrationReferenceEventsBase & { readonly conversationId: string })
  | (IntegrationReferenceEventsBase & { readonly conversationId: null; readonly circleId: string });
