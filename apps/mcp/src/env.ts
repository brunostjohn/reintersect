import { createValidatedEnv } from "@reintersect/effect/utils";
import { Schema } from "effect";

export const env = createValidatedEnv(
  Schema.Struct({
    AXIOM_DATASET: Schema.String,
    AXIOM_TOKEN: Schema.String,
    REDIS_URL: Schema.String,
    APP_ENV: Schema.String.pipe(
      Schema.propertySignature,
      Schema.withConstructorDefault(() => "development"),
    ),
    SENTRY_DSN: Schema.String,
    SENTRY_ORG: Schema.String,
    SENTRY_PROJECT_ID: Schema.String,
    POSTHOG_API_TOKEN: Schema.String,
  }),
);
