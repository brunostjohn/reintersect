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
