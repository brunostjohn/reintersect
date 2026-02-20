/* eslint-disable @typescript-eslint/no-unused-vars */
import type { Cluster, Redis } from "ioredis";
import { BunPostgresAdapter } from "@abcx3/prisma-bun-adapter";
import { type CacheConfig, PrismaExtensionRedis } from "@reintersect/prisma-extension-redis";
import { PrismaClient } from "../generatedClient/client";

const extendPrisma = (prisma: PrismaClient, config: CacheConfig, redis: Redis | Cluster) =>
  prisma.$extends(PrismaExtensionRedis({ config, client: redis as unknown as Redis }));

const unextendPrisma = (connectionString: string, dev = false) => {
  const adapter = new BunPostgresAdapter({
    connectionString,
    maxConnections: 20,
  });
  const prisma = new PrismaClient({
    adapter,
    log: dev ? ["query", "info", "warn", "error"] : undefined,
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
  const prisma = unextendPrisma(connectionString, dev);

  // doing this to have a single return type for the prisma client
  if (seed || !redis) return { prisma };

  const extendedPrisma = extendPrisma(prisma, config!, redis);

  return { prisma, extendedPrisma };
};

export type { JsonValue } from "@prisma/client/runtime/client";
// export { plainToTsQuery } from "../generatedClient/sql";
export type { AutoCacheConfig } from "@reintersect/prisma-extension-redis";
export type {
  Account,
  Apikey,
  Invitation,
  Member,
  MemberChatMessage,
  MemberFavourite,
  Notification,
  Organization,
  Passkey,
  Prisma,
  SsoProvider,
  Subscription,
  Team,
  TeamMember,
  TeamMessageBoardPost,
  TeamMessageBoardPostComment,
  TeamPin,
  TwoFactor,
  User,
  Verification,
} from "../generatedClient/client";
export { CacheCase } from "@reintersect/prisma-extension-redis";
export { PrismaClient } from "../generatedClient/client";
export { TeamRole } from "../generatedClient/enums";
export { PrismaClientService, PrismaConnectionError, PrismaService } from "../generatedEffect";
export * from "../seed/seed";
