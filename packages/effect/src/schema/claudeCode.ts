import { Schema } from "effect";

export const ClaudeCodeParamsSchema = Schema.Struct({
  code: Schema.optional(Schema.String),
  state: Schema.optional(Schema.String),
});

export const ClaudeCodeAccountSchema = Schema.Struct({
  emailAddress: Schema.String.pipe(
    Schema.UndefinedOr,
    Schema.propertySignature,
    Schema.fromKey("email_address"),
  ),
  uuid: Schema.optional(Schema.String),
});

export const ClaudeCodeTokenResponseSchema = Schema.Struct({
  accessToken: Schema.String.pipe(Schema.propertySignature, Schema.fromKey("access_token")),
  refreshToken: Schema.String.pipe(Schema.propertySignature, Schema.fromKey("refresh_token")),
  expiresIn: Schema.Number.pipe(Schema.propertySignature, Schema.fromKey("expires_in")),
  account: Schema.optional(ClaudeCodeAccountSchema),
});

export type ClaudeCodeTokenResponse = Schema.Schema.Type<typeof ClaudeCodeTokenResponseSchema>;

const CapabilitySupport = Schema.Struct({ supported: Schema.optional(Schema.Boolean) });

export const AnthropicModelInfoSchema = Schema.Struct({
  id: Schema.String,
  display_name: Schema.String,
  created_at: Schema.optional(Schema.String),
  max_input_tokens: Schema.optional(Schema.Number),
  max_tokens: Schema.optional(Schema.Number),
  capabilities: Schema.optional(
    Schema.Struct({
      image_input: Schema.optional(CapabilitySupport),
      pdf_input: Schema.optional(CapabilitySupport),
      effort: Schema.optional(
        Schema.Struct({
          low: Schema.optional(CapabilitySupport),
          medium: Schema.optional(CapabilitySupport),
          high: Schema.optional(CapabilitySupport),
          max: Schema.optional(CapabilitySupport),
          xhigh: Schema.optional(CapabilitySupport),
        }),
      ),
    }),
  ),
});

export const AnthropicModelsResponseSchema = Schema.Struct({
  data: Schema.Array(AnthropicModelInfoSchema),
});
