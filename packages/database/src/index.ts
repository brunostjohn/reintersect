/* eslint-disable @typescript-eslint/no-unused-vars */
import type { Redis } from "ioredis";
import { type CacheConfig } from "prisma-extension-redis";

import { PrismaClient } from "../generatedClient";

export const getPrismaClient = (
  connectionString: string,
  config?: CacheConfig,
  client?: Redis,
  seed?: boolean,
  dev = false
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

export { plainToTsQuery } from "../generatedClient/sql";

export type {
  User,
  Account,
  Verification,
  Organization,
  Member,
  Invitation,
  Subscription,
  TwoFactor,
  Passkey,
  SsoProvider,
  Apikey,
  Team,
  TeamMember,
  TeamPin,
  TeamMessageBoardPost,
  TeamMessageBoardPostComment,
  MemberChatMessage,
  MemberFavourite,
} from "../generatedClient";

export { TeamRole } from "../generatedClient";
