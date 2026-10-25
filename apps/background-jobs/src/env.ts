import { createValidatedEnv } from "@reintersect/effect/utils";
import { Schema } from "effect";

export const env = createValidatedEnv(
  Schema.Struct({
    AXIOM_TOKEN: Schema.String,
    AXIOM_DATASET: Schema.String,
    AXIOM_TRACES_DATASET: Schema.optional(Schema.String),
    SENTRY_DSN: Schema.String,
    SENTRY_ORG: Schema.String,
    SENTRY_PROJECT_ID: Schema.String,
    // The worker reaches models through `@effect/ai-openrouter` only. Kept as a
    // literal rather than dropped so a stale `openai`/`azure` value fails at
    // boot instead of silently sending an unrelated key to OpenRouter.
    AI_PROVIDER: Schema.Literal("openrouter"),
    AI_KEY: Schema.String,
    AI_SUMMARY_MODEL: Schema.String,
    DECISION_PROCESSING_ENABLED: Schema.BooleanFromString.pipe(
      Schema.optionalWith({ default: () => true }),
    ),
    AGENT_MEMORY_PROCESSING_ENABLED: Schema.BooleanFromString.pipe(
      Schema.optionalWith({ default: () => true }),
    ),
    RAILWAY_GIT_COMMIT_SHA: Schema.String.pipe(
      Schema.optionalWith({ default: () => "unspecified" }),
    ),
    APP_ENV: Schema.String.pipe(Schema.optionalWith({ default: () => "development" })),
    POSTHOG_API_TOKEN: Schema.String,
    LIVEKIT_URL: Schema.String,
    LIVEKIT_API_KEY: Schema.String,
    LIVEKIT_API_SECRET: Schema.String,
    DEEPGRAM_API_KEY: Schema.String,
    VOICE_SERVICE_URL: Schema.optional(Schema.String),
    VOICE_SERVICE_TOKEN: Schema.optional(Schema.String),
    VOICE_SERVICE_PROXY_KEY: Schema.optional(Schema.String),
    VOICE_SERVICE_PROXY_SECRET: Schema.optional(Schema.String),
    VOICE_IDENTITY_ENABLED: Schema.BooleanFromString.pipe(
      Schema.optionalWith({ default: () => true }),
    ),
    AI_CALL_SUMMARY_MODEL: Schema.optional(Schema.String),
    AI_CALL_DEBRIEF_MODEL: Schema.optional(Schema.String),
    AI_CALL_MINUTE_MODEL: Schema.optional(Schema.String),
    CALL_RSVP_MAILBOX: Schema.String.pipe(
      Schema.optionalWith({ default: () => "calls@rsvp.reintersect.com" }),
    ),
    MUX_TOKEN_ID: Schema.String,
    MUX_TOKEN_SECRET: Schema.String,
    MUX_SIGNING_KEY_ID: Schema.String,
    MUX_SIGNING_PRIVATE_KEY: Schema.String,
    REDIS_URL: Schema.String,
  }),
);
