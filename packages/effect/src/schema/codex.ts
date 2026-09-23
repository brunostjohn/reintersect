import { Schema } from "effect";

export const OpenAITokenResponseSchema = Schema.Struct({
  idToken: Schema.String.pipe(Schema.propertySignature, Schema.fromKey("id_token")),
  accessToken: Schema.String.pipe(Schema.propertySignature, Schema.fromKey("access_token")),
  refreshToken: Schema.String.pipe(Schema.propertySignature, Schema.fromKey("refresh_token")),
  expiresAt: Schema.optional(Schema.Number).pipe(Schema.fromKey("expires_in")),
});

export const OpenAIRefreshResponseSchema = Schema.Struct({
  idToken: Schema.optional(Schema.String).pipe(Schema.fromKey("id_token")),
  accessToken: Schema.String.pipe(Schema.propertySignature, Schema.fromKey("access_token")),
  refreshToken: Schema.optional(Schema.String).pipe(Schema.fromKey("refresh_token")),
  expiresAt: Schema.optional(Schema.Number).pipe(Schema.fromKey("expires_in")),
});

export const DeviceUserCodeResponseSchema = Schema.Struct({
  deviceAuthId: Schema.optional(Schema.String).pipe(Schema.fromKey("device_auth_id")),
  userCode: Schema.optional(Schema.String).pipe(Schema.fromKey("user_code")),
  usercode: Schema.optional(Schema.String),
  interval: Schema.optional(Schema.Union(Schema.Number, Schema.String)),
});

export const DeviceTokenResponseSchema = Schema.Struct({
  authorizationCode: Schema.optional(Schema.String).pipe(Schema.fromKey("authorization_code")),
  codeVerifier: Schema.optional(Schema.String).pipe(Schema.fromKey("code_verifier")),
  codeChallenge: Schema.optional(Schema.String).pipe(Schema.fromKey("code_challenge")),
});

export const CodexModelSchema = Schema.Struct({
  slug: Schema.String,
  display_name: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  visibility: Schema.optional(Schema.String),
  supported_in_api: Schema.optional(Schema.Boolean),
  context_window: Schema.optional(Schema.Number),
  input_modalities: Schema.optional(Schema.Array(Schema.String)),
  supported_reasoning_levels: Schema.optional(
    Schema.Array(Schema.Struct({ effort: Schema.String })),
  ),
  default_reasoning_level: Schema.optional(Schema.String),
  supports_reasoning_summary_parameter: Schema.optional(Schema.Boolean),
  support_verbosity: Schema.optional(Schema.Boolean),
  priority: Schema.optional(Schema.Number),
});

export const CodexModelsResponseSchema = Schema.Struct({
  models: Schema.Array(CodexModelSchema),
});
