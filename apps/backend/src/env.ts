import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string(),
  REDIS_URL: z.string(),
  NODE_ENV: z.string().optional().default("development"),
  GOOGLE_CLIENT_ID: z.string(),
  GOOGLE_CLIENT_SECRET: z.string(),
  RESEND_API_KEY: z.string(),
  SENTRY_DSN: z.string(),
  POSTHOG_API_TOKEN: z.string(),
  SENTRY_ORG: z.string(),
  SENTRY_PROJECT_ID: z.string(),
  GIT_VERSION_HASH: z.string().optional().default("unspecified"),
  AWS_ACCESS_KEY_ID: z.string(),
  AWS_SECRET_ACCESS_KEY: z.string(),
  AWS_SIGN_KEY: z.string(),
  CLOUDFRONT_KEYPAIR_ID: z.string(),
  STRIPE_SECRET_KEY: z.string(),
});

const getEnv = () => {
  // eslint-disable-next-line prefer-destructuring
  const env = process.env;
  const parsedEnv = envSchema.parse(env);

  return parsedEnv;
};

export const env = getEnv();
