import { Schema } from "effect";

export const AgentEnvironmentScope = Schema.Union(
  Schema.Struct({ type: Schema.Literal("member"), id: Schema.String }),
  Schema.Struct({ type: Schema.Literal("organization"), id: Schema.String }),
);

export type AgentEnvironmentScope = Schema.Schema.Type<typeof AgentEnvironmentScope>;

export class AgentEnvironmentEncryptionConfigurationError extends Schema.TaggedError<AgentEnvironmentEncryptionConfigurationError>()(
  "AgentEnvironmentEncryptionConfigurationError",
  { message: Schema.String },
) {}

export class AgentEnvironmentEncryptionError extends Schema.TaggedError<AgentEnvironmentEncryptionError>()(
  "AgentEnvironmentEncryptionError",
  { message: Schema.String },
) {}

export class AgentEnvironmentDecryptionError extends Schema.TaggedError<AgentEnvironmentDecryptionError>()(
  "AgentEnvironmentDecryptionError",
  { message: Schema.String },
) {}

export class AgentEnvironmentAuthenticationError extends Schema.TaggedError<AgentEnvironmentAuthenticationError>()(
  "AgentEnvironmentAuthenticationError",
  { message: Schema.String },
) {}

export class AgentEnvironmentVariableLimitError extends Schema.TaggedError<AgentEnvironmentVariableLimitError>()(
  "AgentEnvironmentVariableLimitError",
  { message: Schema.String },
) {}

export class AgentEnvironmentVariableDuplicateError extends Schema.TaggedError<AgentEnvironmentVariableDuplicateError>()(
  "AgentEnvironmentVariableDuplicateError",
  { key: Schema.String, message: Schema.String },
) {}

export class AgentEnvironmentVariableNotFoundError extends Schema.TaggedError<AgentEnvironmentVariableNotFoundError>()(
  "AgentEnvironmentVariableNotFoundError",
  { id: Schema.String, message: Schema.String },
) {}

export class AgentEnvironmentVariableStoreError extends Schema.TaggedError<AgentEnvironmentVariableStoreError>()(
  "AgentEnvironmentVariableStoreError",
  { operation: Schema.String, message: Schema.String },
) {}
