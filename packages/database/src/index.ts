import { withAccelerate } from "@prisma/extension-accelerate";
// eslint-disable-next-line import/no-relative-packages
import { PrismaClient } from "../generatedClient";

export const getPrismaClient = (
  connectionString: string
  // redis: Redis,
  // options: GetClientOptions
) => {
  const prisma = new PrismaClient({
    datasources: {
      db: {
        url: connectionString,
      },
    },
  });

  return prisma.$extends(withAccelerate());
};

// eslint-disable-next-line import/no-relative-packages
export { plainToTsQuery } from "../generatedClient/sql";
