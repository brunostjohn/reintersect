/* eslint-disable @typescript-eslint/no-unused-vars */
import type { Cluster, Redis } from "ioredis";
import { PrismaExtensionRedis, type CacheConfig } from "@reintersect/prisma-extension-redis";
import { PrismaClient } from "../generatedClient";

const extendPrisma = (prisma: PrismaClient, config: CacheConfig, redis: Redis | Cluster) =>
  prisma.$extends(PrismaExtensionRedis({ config, client: redis }));

export const getPrismaClient = (
  connectionString: string,
  config?: CacheConfig,
  redis?: Redis | Cluster,
  seed?: boolean,
  dev = false
) => {
  const prisma = new PrismaClient({
    datasources: {
      db: {
        url: connectionString,
      },
    },
  });

  // doing this to have a single return type for the prisma client
  if (seed || !redis) return { prisma };

  const extendedPrisma = extendPrisma(prisma, config!, redis);

  return { prisma, extendedPrisma };
};

// export { plainToTsQuery } from "../generatedClient/sql";
export type { AutoCacheConfig } from "@reintersect/prisma-extension-redis";
export { CacheCase } from "@reintersect/prisma-extension-redis";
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
  Notification,
  Prisma,
} from "../generatedClient";
export { TeamRole } from "../generatedClient";
export type { JsonValue } from "@prisma/client/runtime/library";
export { PrismaService, PrismaClientService } from "../generatedEffect";
export { PrismaClient } from "../generatedClient";
export { seed } from "../seed/seed";
