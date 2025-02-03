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

  // const cache = createPrismaCache(redis, options.redisOpts);

  return prisma;
};
