import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string(),
  REDIS_URL: z.string(),
  NODE_ENV: z.string().optional().default("development"),
});

const getEnv = () => {
  // eslint-disable-next-line prefer-destructuring
  const env = process.env;
  const parsedEnv = envSchema.parse(env);

  return parsedEnv;
};

export const env = getEnv();
