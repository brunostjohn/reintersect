import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string(),
  REDIS_HOST: z.string(),
  REDIS_PORT: z.coerce.number(),
  NODE_ENV: z.string().optional().default("development"),
});

const getEnv = () => {
  // eslint-disable-next-line prefer-destructuring
  const env = process.env;
  const parsedEnv = envSchema.parse(env);

  return parsedEnv;
};

const getDebugEnv = () => ({
  DATABASE_URL: "postgres://postgres:postgres@localhost:5432/postgres",
  REDIS_HOST: "localhost",
  REDIS_PORT: 6379,
  NODE_ENV: "development",
});

export const env = process.env.DEV_NOVALIDATE_ENV === "1" ? getDebugEnv() : getEnv();
