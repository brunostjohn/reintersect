import { Schema } from "effect";

export class IntegrationFailedToBuildAuthorizeUrlCause extends Schema.TaggedError<IntegrationFailedToBuildAuthorizeUrlCause>()(
  "IntegrationFailedToBuildAuthorizeUrlCause",
  { originalError: Schema.Option(Schema.Unknown) },
) {}

export class IntegrationFailedToExecuteRequestCause extends Schema.TaggedError<IntegrationFailedToExecuteRequestCause>()(
  "IntegrationFailedToExecuteRequestCause",
  { originalError: Schema.Option(Schema.Unknown), status: Schema.optional(Schema.Number) },
) {}

export class IntegrationFailedToParseTokenResponseCause extends Schema.TaggedError<IntegrationFailedToParseTokenResponseCause>()(
  "IntegrationFailedToParseTokenResponseCause",
  { originalError: Schema.Option(Schema.Unknown) },
) {}

export class IntegrationProviderRejectedGrantCause extends Schema.TaggedError<IntegrationProviderRejectedGrantCause>()(
  "IntegrationProviderRejectedGrantCause",
  { originalError: Schema.Option(Schema.Unknown) },
) {}

export class IntegrationStateMismatchCause extends Schema.TaggedError<IntegrationStateMismatchCause>()(
  "IntegrationStateMismatchCause",
  { originalError: Schema.Option(Schema.Unknown) },
) {}

export class IntegrationMissingCodeCause extends Schema.TaggedError<IntegrationMissingCodeCause>()(
  "IntegrationMissingCodeCause",
  { originalError: Schema.Option(Schema.Unknown) },
) {}

export class IntegrationRefreshRejectedCause extends Schema.TaggedError<IntegrationRefreshRejectedCause>()(
  "IntegrationRefreshRejectedCause",
  { originalError: Schema.Option(Schema.Unknown) },
) {}

export class IntegrationAdapterMisconfiguredCause extends Schema.TaggedError<IntegrationAdapterMisconfiguredCause>()(
  "IntegrationAdapterMisconfiguredCause",
  { originalError: Schema.Option(Schema.Unknown) },
) {}

export class IntegrationGraphqlRejectedCause extends Schema.TaggedError<IntegrationGraphqlRejectedCause>()(
  "IntegrationGraphqlRejectedCause",
  {
    operation: Schema.String,
    messages: Schema.Array(Schema.String),
    originalError: Schema.Option(Schema.Unknown),
  },
) {}

export class IntegrationAdapterError extends Schema.TaggedError<IntegrationAdapterError>()(
  "IntegrationAdapterError",
  {
    cause: Schema.Union(
      IntegrationAdapterMisconfiguredCause,
      IntegrationFailedToBuildAuthorizeUrlCause,
      IntegrationFailedToExecuteRequestCause,
      IntegrationFailedToParseTokenResponseCause,
      IntegrationGraphqlRejectedCause,
      IntegrationProviderRejectedGrantCause,
      IntegrationStateMismatchCause,
      IntegrationMissingCodeCause,
      IntegrationRefreshRejectedCause,
    ),
  },
) {}

export class IntegrationDBConnectionCause extends Schema.TaggedError<IntegrationDBConnectionCause>()(
  "IntegrationDBConnectionCause",
  { originalError: Schema.Option(Schema.Unknown) },
) {}

export class IntegrationRedisCause extends Schema.TaggedError<IntegrationRedisCause>()(
  "IntegrationRedisCause",
  { originalError: Schema.Option(Schema.Unknown) },
) {}

export class IntegrationSetupStateNotFoundCause extends Schema.TaggedError<IntegrationSetupStateNotFoundCause>()(
  "IntegrationSetupStateNotFoundCause",
  { originalError: Schema.Option(Schema.Unknown) },
) {}

export class IntegrationFailedToGeneratePKCECause extends Schema.TaggedError<IntegrationFailedToGeneratePKCECause>()(
  "IntegrationFailedToGeneratePKCECause",
  { originalError: Schema.Option(Schema.Unknown) },
) {}

export class IntegrationRefreshContendedCause extends Schema.TaggedError<IntegrationRefreshContendedCause>()(
  "IntegrationRefreshContendedCause",
  { originalError: Schema.Option(Schema.Unknown) },
) {}

export class IntegrationMisconfiguredCause extends Schema.TaggedError<IntegrationMisconfiguredCause>()(
  "IntegrationMisconfiguredCause",
  { originalError: Schema.Option(Schema.Unknown) },
) {}

export class IntegrationProviderError extends Schema.TaggedError<IntegrationProviderError>()(
  "IntegrationProviderError",
  {
    cause: Schema.Union(
      IntegrationDBConnectionCause,
      IntegrationRedisCause,
      IntegrationSetupStateNotFoundCause,
      IntegrationFailedToGeneratePKCECause,
      IntegrationRefreshContendedCause,
      IntegrationMisconfiguredCause,
    ),
  },
) {}
