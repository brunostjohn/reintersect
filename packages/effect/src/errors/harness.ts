import { Schema } from "effect";
import { ModelProviderSchema } from "#schema/modelProvider";

export class HarnessDisabledError extends Schema.TaggedError<HarnessDisabledError>()(
  "HarnessDisabledError",
  {
    message: Schema.String,
  },
) {}

export class HarnessCredentialsMissingError extends Schema.TaggedError<HarnessCredentialsMissingError>()(
  "HarnessCredentialsMissingError",
  {
    provider: ModelProviderSchema,
    message: Schema.String,
  },
) {}

export class HarnessCredentialsStaleError extends Schema.TaggedError<HarnessCredentialsStaleError>()(
  "HarnessCredentialsStaleError",
  {
    provider: ModelProviderSchema,
    message: Schema.String,
  },
) {}

export class HarnessSandboxUnavailableError extends Schema.TaggedError<HarnessSandboxUnavailableError>()(
  "HarnessSandboxUnavailableError",
  {
    message: Schema.String,
  },
) {}

export class HarnessSessionRestoreError extends Schema.TaggedError<HarnessSessionRestoreError>()(
  "HarnessSessionRestoreError",
  {
    provider: ModelProviderSchema,
    message: Schema.String,
  },
) {}
