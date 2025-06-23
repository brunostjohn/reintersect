import { getPrismaClient } from "../src";

// eslint-disable-next-line turbo/no-undeclared-env-vars
export const { prisma: db } = getPrismaClient(
  process.env.DATABASE_URL!,
  undefined,
  undefined,
  true
);
