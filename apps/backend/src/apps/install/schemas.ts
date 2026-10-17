import {
  ReintersectAppEventTypeSchema,
  ReintersectAppJsonObjectSchema,
  ReintersectAppJsonSchemaSchema,
  ReintersectAppMessageActionContextSchema,
  ReintersectAppScopeSchema,
} from "@reintersect/api/apps";
import { Schema } from "effect";
import { AppDistributionSchema, AppHostingSchema } from "#apps/registry/schemas";

export const AppInstallKindSchema = Schema.Literal("workspace", "dev");

const ClientIdSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));
const RedirectUriSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(2048));
const StateSchema = Schema.String.pipe(Schema.maxLength(1024));
const InstallIdSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64));
const AppIdSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64));

const linkFields = {
  clientId: ClientIdSchema,
  redirectUri: RedirectUriSchema,
  codeChallenge: Schema.String.pipe(Schema.maxLength(256)),
  codeChallengeMethod: Schema.String.pipe(Schema.maxLength(32)),
  kind: AppInstallKindSchema,
};

export const AppInstallRequestPayload = Schema.Struct(linkFields);

export const ApproveAppInstallPayload = Schema.Struct({
  ...linkFields,
  state: Schema.optional(StateSchema),
  config: ReintersectAppJsonObjectSchema,
});

export const DenyAppInstallPayload = Schema.Struct({
  clientId: ClientIdSchema,
  redirectUri: RedirectUriSchema,
  state: Schema.optional(StateSchema),
});

export const AppDirectInstallRequestPayload = Schema.Struct({
  appId: AppIdSchema,
  kind: AppInstallKindSchema,
});

export const ApproveAppDirectInstallPayload = Schema.Struct({
  appId: AppIdSchema,
  kind: AppInstallKindSchema,
  config: ReintersectAppJsonObjectSchema,
});

export const AppInstallIdPayload = Schema.Struct({ installId: InstallIdSchema });

export const SwitchDevInstallVersionPayload = Schema.Struct({
  installId: InstallIdSchema,
  versionId: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64)),
});

export const ApproveAppReconsentPayload = Schema.Struct({
  installId: InstallIdSchema,
  config: Schema.optional(ReintersectAppJsonObjectSchema),
});

export const AppConsentAccessSchema = Schema.Struct({
  scopes: Schema.Array(ReintersectAppScopeSchema),
  events: Schema.Array(ReintersectAppEventTypeSchema),
  egressHosts: Schema.Array(Schema.String),
  domains: Schema.Array(Schema.Struct({ domain: Schema.String, verified: Schema.Boolean })),
  mcpUrl: Schema.NullOr(Schema.String),
  blocks: Schema.Array(
    Schema.Struct({ type: Schema.String, title: Schema.String, insertable: Schema.Boolean }),
  ),
  actions: Schema.Array(
    Schema.Struct({
      blockType: Schema.String,
      name: Schema.String,
      title: Schema.String,
      description: Schema.NullOr(Schema.String),
      readOnly: Schema.Boolean,
      destructive: Schema.Boolean,
      agent: Schema.Boolean,
    }),
  ),
  references: Schema.Array(Schema.Struct({ kind: Schema.String, title: Schema.String })),
  messageActions: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      label: Schema.String,
      context: ReintersectAppMessageActionContextSchema,
    }),
  ),
});

export const AppConsentAppSchema = Schema.Struct({
  id: Schema.String,
  slug: Schema.String,
  name: Schema.String,
  description: Schema.NullOr(Schema.String),
  iconAssetId: Schema.NullOr(Schema.String),
  hosting: AppHostingSchema,
  distribution: AppDistributionSchema,
  publisherName: Schema.String,
  sameWorkspace: Schema.Boolean,
});

export const AppConsentVersionSchema = Schema.Struct({
  id: Schema.String,
  number: Schema.Int,
  accessDigest: Schema.String,
});

export const AppInstallStatusSchema = Schema.Literal("active", "awaitingReconsent");

export const AppExistingInstallSchema = Schema.Struct({
  installId: Schema.String,
  status: AppInstallStatusSchema,
  versionNumber: Schema.Int,
});

export const AppDirectInstallRequestSchema = Schema.Struct({
  kind: AppInstallKindSchema,
  app: AppConsentAppSchema,
  version: AppConsentVersionSchema,
  access: AppConsentAccessSchema,
  installConfig: Schema.NullOr(ReintersectAppJsonSchemaSchema),
  configuredKeys: Schema.Array(Schema.String),
  existing: Schema.NullOr(AppExistingInstallSchema),
  canApprove: Schema.Boolean,
  devInstallAvailable: Schema.Boolean,
});

export const AppInstallRequestSchema = Schema.Struct({
  ...AppDirectInstallRequestSchema.fields,
  redirectOrigin: Schema.String,
});

export const AppInstallApprovalSchema = Schema.Struct({
  installId: Schema.String,
  redirectUrl: Schema.String,
});

export const AppInstallDenialSchema = Schema.Struct({ redirectUrl: Schema.String });

export const AppReconsentRequestSchema = Schema.Struct({
  installId: Schema.String,
  app: AppConsentAppSchema,
  currentVersion: Schema.Struct({ id: Schema.String, number: Schema.Int }),
  version: AppConsentVersionSchema,
  access: AppConsentAccessSchema,
  added: AppConsentAccessSchema,
  installConfig: Schema.NullOr(ReintersectAppJsonSchemaSchema),
  configuredKeys: Schema.Array(Schema.String),
  canApprove: Schema.Boolean,
});

export const AppInstallSummarySchema = Schema.Struct({
  installId: Schema.String,
  status: AppInstallStatusSchema,
  versionNumber: Schema.Int,
  scopes: Schema.Array(ReintersectAppScopeSchema),
});
