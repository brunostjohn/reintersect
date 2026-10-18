import type { ReintersectAppScriptIdentity } from "./types";
import { Option, Schema } from "effect";
import { isReintersectAppEgressEntry } from "#apps/egress";

export const REINTERSECT_APP_DISPATCH_TARGET_VERSION = 1 as const;

export const REINTERSECT_APP_RUNTIME_EGRESS_HOSTS_MAX = 50;

const PUBLISHED_SCRIPT = /^app_([A-Za-z0-9_-]{1,64})_v[0-9]+$/;

const PREVIEW_LOADER_ID = /^([A-Za-z0-9_-]{1,64}):[0-9a-f]{64}:[0-9a-f]{64}$/;

interface ScriptOwnership {
  readonly appId: string;
  readonly script: string;
}

export const ReintersectAppRuntimeIdSchema = Schema.String.pipe(
  Schema.pattern(/^[A-Za-z0-9_-]{1,64}$/),
);

export const ReintersectAppRuntimeSlugSchema = Schema.String.pipe(
  Schema.pattern(/^[a-z0-9-]{3,32}$/),
);

const ScriptNameSchema = Schema.String.pipe(Schema.pattern(/^[a-z0-9_-]{1,63}$/));

export const ReintersectAppRuntimeEgressHostsSchema = Schema.Array(
  Schema.String.pipe(Schema.filter(isReintersectAppEgressEntry)),
).pipe(Schema.maxItems(REINTERSECT_APP_RUNTIME_EGRESS_HOSTS_MAX));

const BundleFields = {
  bundleSha: Schema.String.pipe(Schema.pattern(/^[0-9a-f]{64}$/)),
  compatibilityDate: Schema.String.pipe(Schema.pattern(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)),
  envDigest: Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9_=-]{1,128}$/)),
};

export const ReintersectAppRuntimeBundleSchema = Schema.Struct(BundleFields);
export type ReintersectAppRuntimeBundle = typeof ReintersectAppRuntimeBundleSchema.Type;

export const reintersectAppScriptName = ({ appId, number }: ReintersectAppScriptIdentity) =>
  `app_${appId}_v${number}`;

const publishedScriptOwner = (script: string) =>
  Option.fromNullable(PUBLISHED_SCRIPT.exec(script)?.[1]);

export const reintersectAppScriptOwner = (scriptName: string) =>
  Option.orElse(publishedScriptOwner(scriptName), () =>
    Option.fromNullable(PREVIEW_LOADER_ID.exec(scriptName)?.[1]),
  );

const ownsPublishedScript = ({ appId, script }: ScriptOwnership) =>
  Option.contains(publishedScriptOwner(script), appId);

const DispatchTargetFields = {
  v: Schema.Literal(REINTERSECT_APP_DISPATCH_TARGET_VERSION),
  appId: ReintersectAppRuntimeIdSchema,
  installId: ReintersectAppRuntimeIdSchema,
  versionId: ReintersectAppRuntimeIdSchema,
  egressHosts: ReintersectAppRuntimeEgressHostsSchema,
};

export const ReintersectAppPublishedTargetSchema = Schema.Struct({
  ...DispatchTargetFields,
  kind: Schema.Literal("published"),
  script: ScriptNameSchema,
  bundle: Schema.optional(ReintersectAppRuntimeBundleSchema),
}).pipe(Schema.filter(ownsPublishedScript));
export type ReintersectAppPublishedTarget = typeof ReintersectAppPublishedTargetSchema.Type;

export const ReintersectAppPreviewTargetSchema = Schema.Struct({
  ...DispatchTargetFields,
  ...BundleFields,
  kind: Schema.Literal("previewBundle"),
  previewId: ReintersectAppRuntimeIdSchema,
}).pipe(Schema.filter(({ previewId, versionId }) => previewId === versionId));
export type ReintersectAppPreviewTarget = typeof ReintersectAppPreviewTargetSchema.Type;

export const ReintersectAppDispatchTargetSchema = Schema.Union(
  ReintersectAppPublishedTargetSchema,
  ReintersectAppPreviewTargetSchema,
);
export type ReintersectAppDispatchTarget = typeof ReintersectAppDispatchTargetSchema.Type;

export const ReintersectAppDispatchTargetHeaderSchema = Schema.compose(
  Schema.StringFromBase64Url,
  Schema.parseJson(ReintersectAppDispatchTargetSchema),
);

export const ReintersectAppInboundTargetSchema = Schema.Struct({
  appId: ReintersectAppRuntimeIdSchema,
  versionId: ReintersectAppRuntimeIdSchema,
  script: ScriptNameSchema,
  egressHosts: ReintersectAppRuntimeEgressHostsSchema,
  bundle: Schema.optional(ReintersectAppRuntimeBundleSchema),
}).pipe(Schema.filter(ownsPublishedScript));
export type ReintersectAppInboundTarget = typeof ReintersectAppInboundTargetSchema.Type;

export const ReintersectAppInboundLookupSchema = Schema.Union(
  Schema.Struct({ slug: ReintersectAppRuntimeSlugSchema }),
  Schema.Struct({ appId: ReintersectAppRuntimeIdSchema }),
);
export type ReintersectAppInboundLookup = typeof ReintersectAppInboundLookupSchema.Type;
