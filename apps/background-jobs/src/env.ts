import { createValidatedEnv } from "@reintersect/effect/utils";
import { Schema } from "effect";

export const env = createValidatedEnv(
  Schema.Struct({
    AXIOM_TOKEN: Schema.String,
    AXIOM_DATASET: Schema.String,
    SENTRY_DSN: Schema.String,
    SENTRY_ORG: Schema.String,
    SENTRY_PROJECT_ID: Schema.String,
    AI_PROVIDER: Schema.Union(
      Schema.Literal("openai"),
      Schema.Literal("azure"),
      Schema.Literal("openrouter"),
    ),
    AI_KEY: Schema.String,
    AI_SUMMARY_MODEL: Schema.String,
    RAILWAY_GIT_COMMIT_SHA: Schema.String.pipe(
      Schema.optionalWith({ default: () => "unspecified" }),
    ),
    APP_ENV: Schema.String.pipe(Schema.optionalWith({ default: () => "development" })),
    POSTHOG_API_TOKEN: Schema.String,
    REDIS_URL: Schema.String,
  }),
);
