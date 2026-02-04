/* eslint-disable @typescript-eslint/no-unused-vars */
import type { Cluster, Redis } from "ioredis";
import { PrismaExtensionRedis, type CacheConfig } from "@reintersect/prisma-extension-redis";
import { PrismaClient } from "../generatedClient/client";
import { PrismaPg } from "@prisma/adapter-pg";

const extendPrisma = (prisma: PrismaClient, config: CacheConfig, redis: Redis | Cluster) =>
  prisma.$extends(PrismaExtensionRedis({ config, client: redis as unknown as Redis }));

const unextendPrisma = (connectionString: string) => {
  const adapter = new PrismaPg({
    connectionString,
  });
  const prisma = new PrismaClient({
    adapter,
  });
  return prisma;
};

type ExtendedPrisma = ReturnType<typeof extendPrisma>;
type UnextendedPrisma = ReturnType<typeof unextendPrisma>;

type Prisma = ExtendedPrisma | UnextendedPrisma;

export const getPrismaClient = (
  connectionString: string,
  config?: CacheConfig,
  redis?: Redis | Cluster,
  seed?: boolean,
  dev = false,
): { prisma: Prisma; extendedPrisma?: ExtendedPrisma } => {
  const prisma = unextendPrisma(connectionString);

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
} from "../generatedClient/client";
export { TeamRole } from "../generatedClient/enums";
export type { JsonValue } from "@prisma/client/runtime/client";
export { PrismaService, PrismaClientService, PrismaConnectionError } from "../generatedEffect";
export { PrismaClient } from "../generatedClient/client";
export * from "../seed/seed";
