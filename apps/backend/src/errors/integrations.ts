import { Schema } from "effect";
import { IntegrationProviderSchema } from "#schema/integrations";

export class IntegrationUpstreamCause extends Schema.TaggedError<IntegrationUpstreamCause>()(
  "IntegrationUpstreamCause",
  {
    provider: IntegrationProviderSchema,
    operation: Schema.String,
  },
) {}

export class IntegrationNotConfiguredCause extends Schema.TaggedError<IntegrationNotConfiguredCause>()(
  "IntegrationNotConfiguredCause",
  {
    provider: IntegrationProviderSchema,
  },
) {}

export class IntegrationGrantRejectedCause extends Schema.TaggedError<IntegrationGrantRejectedCause>()(
  "IntegrationGrantRejectedCause",
  {
    provider: IntegrationProviderSchema,
  },
) {}

export class IntegrationReauthenticationRequiredCause extends Schema.TaggedError<IntegrationReauthenticationRequiredCause>()(
  "IntegrationReauthenticationRequiredCause",
  {
    provider: IntegrationProviderSchema,
  },
) {}

export class IntegrationNotConnectedCause extends Schema.TaggedError<IntegrationNotConnectedCause>()(
  "IntegrationNotConnectedCause",
  {
    provider: IntegrationProviderSchema,
  },
) {}

export const IntegrationErrorCause = Schema.Union(
  IntegrationUpstreamCause,
  IntegrationNotConfiguredCause,
  IntegrationGrantRejectedCause,
  IntegrationReauthenticationRequiredCause,
  IntegrationNotConnectedCause,
);
export type IntegrationErrorCause = Schema.Schema.Type<typeof IntegrationErrorCause>;

export class IntegrationError extends Schema.TaggedError<IntegrationError>()("IntegrationError", {
  message: Schema.String,
  cause: IntegrationErrorCause,
}) {}
