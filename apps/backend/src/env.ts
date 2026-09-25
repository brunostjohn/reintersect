import { createValidatedEnv } from "@reintersect/effect/utils";
import { Schema } from "effect";

export const env = createValidatedEnv(
  Schema.Struct({
    DATABASE_URL: Schema.String,
    REDIS_URL: Schema.String,
    APP_ENV: Schema.String.pipe(
      Schema.propertySignature,
      Schema.withConstructorDefault(() => "development"),
    ),
    GOOGLE_CLIENT_ID: Schema.String,
    GOOGLE_CLIENT_SECRET: Schema.String,
    GOOGLE_OAUTH_PROXY_SECRET: Schema.optional(Schema.String),
    RESEND_API_KEY: Schema.String,
    SENTRY_DSN: Schema.String,
    POSTHOG_API_TOKEN: Schema.String,
    SENTRY_ORG: Schema.String,
    SENTRY_PROJECT_ID: Schema.String,
    RAILWAY_GIT_COMMIT_SHA: Schema.optional(Schema.String).pipe(
      Schema.withConstructorDefault(() => "unspecified"),
    ),
    R2_ACCESS_KEY_ID: Schema.String,
    R2_SECRET_ACCESS_KEY: Schema.String,
    R2_ENDPOINT: Schema.String,
    STRIPE_SECRET_KEY_V2: Schema.String,
    STRIPE_WEBHOOK_SECRET_V2: Schema.String,
    INTERCOM_API_SECRET: Schema.String,
    INTERCOM_HMAC_KEY: Schema.String,
    FEATUREBASE_USER_HASH_KEY: Schema.String,
    FEATUREBASE_JWT_SECRET: Schema.String,
    ASSET_THUMBNAIL_SIGNING_SECRET: Schema.String,
    AI_PROVIDER: Schema.Union(
      Schema.Literal("openai"),
      Schema.Literal("azure"),
      Schema.Literal("openrouter"),
    ),
    AI_KEY: Schema.String,
    AI_SUMMARY_MODEL: Schema.String,
    MEILISEARCH_MASTER_KEY: Schema.String,
    AXIOM_TOKEN: Schema.String,
    AXIOM_DATASET: Schema.String,
    AXIOM_TRACES_DATASET: Schema.optional(Schema.String),
    APOLLO_BUCKET_NAME: Schema.String,
    APHRODITE_BUCKET_NAME: Schema.String,
    APP_STAGE: Schema.String,
    DISABLE_WAITLIST: Schema.BooleanFromString.pipe(Schema.optionalWith({ default: () => false })),
  }),
);
