import { getPrismaClient } from "../src";
import Redis from "ioredis";

// eslint-disable-next-line turbo/no-undeclared-env-vars
export const { prisma: db } = getPrismaClient(
  process.env.DATABASE_URL!,
  undefined,
  undefined,
  true
);

export const redis = new Redis("redis://localhost:6379");
