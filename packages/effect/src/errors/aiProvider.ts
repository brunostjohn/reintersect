import { Schema } from "effect";
import { ModelProviderSchema } from "#schema/modelProvider";

export const AIProviderLimitWindow = Schema.Literal(
  "five-hour",
  "seven-day",
  "seven-day-opus",
  "seven-day-sonnet",
  "overage",
  "unknown",
);
export type AIProviderLimitWindow = Schema.Schema.Type<typeof AIProviderLimitWindow>;

export const AIProviderLimitScope = Schema.Literal("account", "model");
export type AIProviderLimitScope = Schema.Schema.Type<typeof AIProviderLimitScope>;

export class AIProviderOverloadedCause extends Schema.TaggedError<AIProviderOverloadedCause>()(
  "AIProviderOverloadedCause",
  {
    provider: ModelProviderSchema,
    status: Schema.Option(Schema.Number),
    retryAfterMillis: Schema.Option(Schema.Number),
    originalError: Schema.Option(Schema.Unknown),
    message: Schema.String,
  },
) {}

export class AIProviderRateLimitedCause extends Schema.TaggedError<AIProviderRateLimitedCause>()(
  "AIProviderRateLimitedCause",
  {
    provider: ModelProviderSchema,
    status: Schema.Option(Schema.Number),
    window: AIProviderLimitWindow,
    resetsAt: Schema.Option(Schema.Number),
    retryAfterMillis: Schema.Option(Schema.Number),
    originalError: Schema.Option(Schema.Unknown),
    message: Schema.String,
  },
) {}

export class AIProviderUsageLimitReachedCause extends Schema.TaggedError<AIProviderUsageLimitReachedCause>()(
  "AIProviderUsageLimitReachedCause",
  {
    provider: ModelProviderSchema,
    window: AIProviderLimitWindow,
    scope: AIProviderLimitScope,
    planType: Schema.Option(Schema.String),
    resetsAt: Schema.Option(Schema.Number),
    promoMessage: Schema.Option(Schema.String),
    accountsExhausted: Schema.Option(Schema.Number),
    originalError: Schema.Option(Schema.Unknown),
    message: Schema.String,
  },
) {}

export class AIProviderCredentialsRejectedCause extends Schema.TaggedError<AIProviderCredentialsRejectedCause>()(
  "AIProviderCredentialsRejectedCause",
  {
    provider: ModelProviderSchema,
    status: Schema.Option(Schema.Number),
    revoked: Schema.Boolean,
    originalError: Schema.Option(Schema.Unknown),
    message: Schema.String,
  },
) {}

export class AIProviderBillingCause extends Schema.TaggedError<AIProviderBillingCause>()(
  "AIProviderBillingCause",
  {
    provider: ModelProviderSchema,
    status: Schema.Option(Schema.Number),
    originalError: Schema.Option(Schema.Unknown),
    message: Schema.String,
  },
) {}

export class AIProviderRequestRejectedCause extends Schema.TaggedError<AIProviderRequestRejectedCause>()(
  "AIProviderRequestRejectedCause",
  {
    provider: ModelProviderSchema,
    status: Schema.Option(Schema.Number),
    providerErrorType: Schema.Option(Schema.String),
    providerMessage: Schema.Option(Schema.String),
    originalError: Schema.Option(Schema.Unknown),
    message: Schema.String,
  },
) {}

export class AIProviderUnavailableCause extends Schema.TaggedError<AIProviderUnavailableCause>()(
  "AIProviderUnavailableCause",
  {
    provider: ModelProviderSchema,
    status: Schema.Option(Schema.Number),
    originalError: Schema.Option(Schema.Unknown),
    message: Schema.String,
  },
) {}

export const AIProviderCause = Schema.Union(
  AIProviderOverloadedCause,
  AIProviderRateLimitedCause,
  AIProviderUsageLimitReachedCause,
  AIProviderCredentialsRejectedCause,
  AIProviderBillingCause,
  AIProviderRequestRejectedCause,
  AIProviderUnavailableCause,
);
export type AIProviderCause = Schema.Schema.Type<typeof AIProviderCause>;
