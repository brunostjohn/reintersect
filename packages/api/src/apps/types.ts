import type { Schema } from "effect";
import type { ReintersectAppVersionSchema } from "./deploy";
import type {
  REINTERSECT_APP_MANIFEST_INVALID_REASONS,
  REINTERSECT_APP_PATTERN_INVALID_REASONS,
} from "./deployErrors";
import type { ReintersectAppMiddlewareErrorSchema } from "./errorUnions";
import type { ReintersectAppInteractiveDeliverySchema } from "./interactive";
import type {
  ReintersectAppBlockActionResultSchema,
  ReintersectAppBlockRenderResultSchema,
} from "./interactiveResults";
import type { ReintersectAppLifecycleDeliverySchema } from "./lifecycle";
import type { ReintersectAppManifestSchema } from "./manifest";
import type {
  ReintersectAppEventTypeSchema,
  ReintersectAppJsonObjectSchema,
  ReintersectAppJsonSchemaSchema,
  ReintersectAppOpenEventTypeSchema,
  ReintersectAppOpenScopeSchema,
  ReintersectAppScopeSchema,
} from "./primitives";
import type { ReintersectAppBlockSchema } from "./push";
import type { ReintersectAppReferenceResolutionSchema } from "./rendered";
import type {
  ReintersectAppClientPrincipalSchema,
  ReintersectAppDeveloperPrincipalSchema,
  ReintersectAppInstallPrincipalSchema,
  ReintersectAppInteractionPrincipalSchema,
  ReintersectAppPrincipalSchema,
} from "./server";

export interface ReintersectAppPublicSuffixList {
  readonly isPublicSuffix: (domain: string) => boolean;
}

export type ReintersectAppPatternHost =
  | { readonly kind: "exact"; readonly name: string }
  | { readonly kind: "subdomains"; readonly suffix: string }
  | { readonly kind: "optionalSubdomains"; readonly suffix: string };

export type ReintersectAppPatternSegment =
  | { readonly kind: "literal"; readonly value: string }
  | { readonly kind: "param"; readonly name: string };

export type ReintersectAppPatternTail =
  | { readonly kind: "none" }
  | { readonly kind: "optionalParam"; readonly name: string }
  | { readonly kind: "wildcard" };

export interface ReintersectAppCompiledPattern {
  readonly source: string;
  readonly host: ReintersectAppPatternHost;
  readonly segments: ReadonlyArray<ReintersectAppPatternSegment>;
  readonly tail: ReintersectAppPatternTail;
  readonly trailingSlash: boolean;
}

export type ReintersectAppPatternParams = Readonly<Record<string, string>>;

export type ReintersectAppPatternInvalidReason =
  (typeof REINTERSECT_APP_PATTERN_INVALID_REASONS)[number];

export type ReintersectAppManifestInvalidReason =
  (typeof REINTERSECT_APP_MANIFEST_INVALID_REASONS)[number];

export interface ReintersectAppJsonSchemaBudget {
  readonly nodes: number;
  readonly bytes: number;
}

export type ReintersectAppJsonSchemaComplexity = "cyclic" | "oversized" | "unsupported-reference";

export interface ReintersectAppPatternIssue {
  readonly reason: ReintersectAppPatternInvalidReason;
  readonly message: string;
}

export interface ReintersectAppManifestPattern {
  readonly kind: string;
  readonly patternId: string;
  readonly compiled: ReintersectAppCompiledPattern;
}

export interface ReintersectAppValidatedManifest {
  readonly manifest: ReintersectAppManifest;
  readonly patterns: ReadonlyArray<ReintersectAppManifestPattern>;
}

export type ReintersectAppScope = Schema.Schema.Type<typeof ReintersectAppScopeSchema>;
export type ReintersectAppOpenScope = Schema.Schema.Type<typeof ReintersectAppOpenScopeSchema>;
export type ReintersectAppEventType = Schema.Schema.Type<typeof ReintersectAppEventTypeSchema>;
export type ReintersectAppOpenEventType = Schema.Schema.Type<
  typeof ReintersectAppOpenEventTypeSchema
>;
export type ReintersectAppJsonObject = Schema.Schema.Type<typeof ReintersectAppJsonObjectSchema>;
export type ReintersectAppJsonSchema = Schema.Schema.Type<typeof ReintersectAppJsonSchemaSchema>;
export type ReintersectAppManifest = Schema.Schema.Type<typeof ReintersectAppManifestSchema>;
export type ReintersectAppManifestEncoded = Schema.Schema.Encoded<
  typeof ReintersectAppManifestSchema
>;

export type ReintersectAppInstallPrincipal = Schema.Schema.Type<
  typeof ReintersectAppInstallPrincipalSchema
>;
export type ReintersectAppInteractionPrincipal = Schema.Schema.Type<
  typeof ReintersectAppInteractionPrincipalSchema
>;
export type ReintersectAppPrincipal = Schema.Schema.Type<typeof ReintersectAppPrincipalSchema>;
export type ReintersectAppClientPrincipal = Schema.Schema.Type<
  typeof ReintersectAppClientPrincipalSchema
>;
export type ReintersectAppDeveloperPrincipal = Schema.Schema.Type<
  typeof ReintersectAppDeveloperPrincipalSchema
>;
export type ReintersectAppMiddlewareError = Schema.Schema.Type<
  typeof ReintersectAppMiddlewareErrorSchema
>;

export type ReintersectAppBlock = Schema.Schema.Type<typeof ReintersectAppBlockSchema>;
export type ReintersectAppVersion = Schema.Schema.Type<typeof ReintersectAppVersionSchema>;
export type ReintersectAppInteractiveDelivery = Schema.Schema.Type<
  typeof ReintersectAppInteractiveDeliverySchema
>;
export type ReintersectAppLifecycleDelivery = Schema.Schema.Type<
  typeof ReintersectAppLifecycleDeliverySchema
>;
export type ReintersectAppBlockRenderResult = Schema.Schema.Encoded<
  typeof ReintersectAppBlockRenderResultSchema
>;
export type ReintersectAppBlockActionResult = Schema.Schema.Encoded<
  typeof ReintersectAppBlockActionResultSchema
>;
export type ReintersectAppReferenceResolution = Schema.Schema.Encoded<
  typeof ReintersectAppReferenceResolutionSchema
>;
