import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string(),
  REDIS_URL: z.string(),
  APP_ENV: z.string().optional().default("development"),
  GOOGLE_CLIENT_ID: z.string(),
  GOOGLE_CLIENT_SECRET: z.string(),
  RESEND_API_KEY: z.string(),
  SENTRY_DSN: z.string(),
  POSTHOG_API_TOKEN: z.string(),
  SENTRY_ORG: z.string(),
  SENTRY_PROJECT_ID: z.string(),
  GIT_VERSION_HASH: z.string().optional().default("unspecified"),
  APHRODITE_AWS_ACCESS_KEY_ID: z.string(),
  APHRODITE_AWS_SECRET_ACCESS_KEY: z.string(),
  APHRODITE_S3_ENDPOINT: z.string(),
  CLOUDFRONT_KEYPAIR_ID: z.string(),
  STRIPE_SECRET_KEY_V2: z.string(),
  STRIPE_WEBHOOK_SECRET_V2: z.string(),
  INTERCOM_API_SECRET: z.string(),
  INTERCOM_HMAC_KEY: z.string(),
  FEATUREBASE_USER_HASH_KEY: z.string(),
  FEATUREBASE_JWT_SECRET: z.string(),
  AI_PROVIDER: z.enum(["openai", "azure", "openrouter"]),
  AI_KEY: z.string(),
  AI_SUMMARY_MODEL: z.string(),
  MEILISEARCH_MASTER_KEY: z.string(),
  AXIOM_TOKEN: z.string(),
  AXIOM_DATASET: z.string(),
  CLOUDFRONT_PRIVATE_KEY_BASE64_ENCODED: z.string(),
  CLOUDFRONT_PUBLIC_KEY_BASE64_ENCODED: z.string(),
  APOLLO_BUCKET_NAME: z.string(),
  APOLLO_AWS_ACCESS_KEY_ID: z.string(),
  APOLLO_AWS_SECRET_ACCESS_KEY: z.string(),
  APOLLO_S3_ENDPOINT: z.string(),
  APHRODITE_BUCKET_NAME: z.string(),
});

const getEnv = () => {
  const env = process.env;
  const parsedEnv = envSchema.parse(env);

  return parsedEnv;
};

export const env =
  process.env.DEV_NOVALIDATE_ENV || process.env.VITEST
    ? ({
        ...process.env,
        RESEND_API_KEY: "re_22222222222222222222222222222222",
        STRIPE_SECRET_KEY_V2: "sk_test_51QyDlFAmTcK8pAON2TTKQbXe",
        STRIPE_WEBHOOK_SECRET_V2: "whsec_22222222222222222222222222222222",
        REDIS_URL: "redis://localhost:6379",
        DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/postgres",
      } as unknown as z.infer<typeof envSchema>)
    : getEnv();
