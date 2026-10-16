import { Schema } from "effect";

export class SecretEnvelopeConfigurationError extends Schema.TaggedError<SecretEnvelopeConfigurationError>()(
  "SecretEnvelopeConfigurationError",
  { message: Schema.String },
) {}

export class SecretEnvelopeEncryptionError extends Schema.TaggedError<SecretEnvelopeEncryptionError>()(
  "SecretEnvelopeEncryptionError",
  { message: Schema.String },
) {}

export class SecretEnvelopeDecryptionError extends Schema.TaggedError<SecretEnvelopeDecryptionError>()(
  "SecretEnvelopeDecryptionError",
  { message: Schema.String },
) {}

export class SecretEnvelopeAuthenticationError extends Schema.TaggedError<SecretEnvelopeAuthenticationError>()(
  "SecretEnvelopeAuthenticationError",
  { message: Schema.String },
) {}
