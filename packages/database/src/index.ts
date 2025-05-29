import type { Redis } from "ioredis";
import { PrismaExtensionRedis, type CacheConfig } from "prisma-extension-redis";
// eslint-disable-next-line import/no-relative-packages
import { PrismaClient } from "../generatedClient";

export const getPrismaClient = (
  connectionString: string,
  config?: CacheConfig,
  client?: Redis,
  seed?: boolean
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

  // if (seed) return prisma;
  return prisma;
  // const extendedPrisma = prisma.$extends(
  //   PrismaExtensionRedis({ config: config!, client: { lazyConnect: true } })
  // );
  // extendedPrisma.redis.quit();
  // // @ts-expect-error - hacky ass fix
  // extendedPrisma.redis = client;

  // return extendedPrisma;
};

export { CacheCase, type AutoCacheConfig, type CacheConfig } from "prisma-extension-redis";
// eslint-disable-next-line import/no-relative-packages
export { plainToTsQuery } from "../generatedClient/sql";
