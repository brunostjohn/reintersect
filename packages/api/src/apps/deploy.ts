import { HttpApiSchema, Multipart } from "@effect/platform";
import { Option, Schema } from "effect";
import {
  ReintersectDateSchema,
  ReintersectHttpUrlSchema,
  ReintersectWorkspaceIdSchema,
} from "#schemas/primitives";
import { reintersectApiStrictAnnotations } from "#schemas/strict";
import { ReintersectAppManifestSchema } from "./manifest";
import {
  openLiteral,
  REINTERSECT_APP_URL_MAX_LENGTH,
  ReintersectAppHttpsUrlSchema,
  ReintersectAppIdSchema,
  ReintersectAppInstallIdSchema,
  ReintersectAppVersionIdSchema,
  ReintersectAppVersionNumberSchema,
} from "./primitives";

export const REINTERSECT_APP_BUNDLE_MAX_BYTES = 10 * 1024 * 1024;

const secret = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(512));

export const ReintersectAppOAuthTokenPayloadSchema = Schema.Struct({
  grant_type: Schema.Literal("authorization_code"),
  code: secret,
  redirect_uri: ReintersectHttpUrlSchema.pipe(Schema.maxLength(REINTERSECT_APP_URL_MAX_LENGTH)),
  code_verifier: Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9._~-]{43,128}$/)),
  client_id: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)),
  client_secret: secret,
})
  .annotations(reintersectApiStrictAnnotations)
  .pipe(HttpApiSchema.withEncoding({ kind: "UrlParams" }));

export const ReintersectAppOAuthTokenSchema = Schema.Struct({
  install_id: ReintersectAppInstallIdSchema,
  workspace_id: ReintersectWorkspaceIdSchema,
  scope: Schema.String,
});

export const ReintersectAppInstallPathSchema = Schema.Struct({
  installId: ReintersectAppInstallIdSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppInstallAccessTokenSchema = Schema.Struct({
  token: Schema.String,
  expires_at: ReintersectDateSchema,
});

export const ReintersectAppOidcExchangePayloadSchema = Schema.Struct({
  appId: ReintersectAppIdSchema,
  token: Schema.String.pipe(
    Schema.maxLength(8192),
    Schema.pattern(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/),
  ),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppDeployTokenSchema = Schema.Struct({
  appId: ReintersectAppIdSchema,
  deployToken: Schema.String,
  expiresAt: ReintersectDateSchema,
  previewOnly: Schema.Boolean,
});

export const ReintersectAppPathSchema = Schema.Struct({
  appId: ReintersectAppIdSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppReleaseTargetSchema = Schema.Literal("preview", "production");

export const ReintersectAppSyncManifestPayloadSchema = Schema.Struct({
  manifest: ReintersectAppManifestSchema,
  target: ReintersectAppReleaseTargetSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppUploadVersionPayloadSchema = HttpApiSchema.Multipart(
  Schema.Struct({
    bundle: Multipart.SingleFileSchema,
    manifest: Schema.parseJson(ReintersectAppManifestSchema),
    compatDate: Schema.String.pipe(Schema.pattern(/^\d{4}-\d{2}-\d{2}$/)),
    target: ReintersectAppReleaseTargetSchema,
  }),
  {
    fieldMimeTypes: ["application/json"],
    maxFileSize: Option.some(REINTERSECT_APP_BUNDLE_MAX_BYTES),
  },
).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppVersionSchema = Schema.Struct({
  id: ReintersectAppVersionIdSchema,
  appId: ReintersectAppIdSchema,
  number: ReintersectAppVersionNumberSchema,
  status: openLiteral("preview", "published", "superseded"),
  target: openLiteral("preview", "production"),
  manifestHash: Schema.String,
  bundleSha: Schema.NullOr(Schema.String),
  reconsentRequired: Schema.Boolean,
  playgroundUrl: Schema.NullOr(ReintersectAppHttpsUrlSchema),
  createdAt: ReintersectDateSchema,
});
