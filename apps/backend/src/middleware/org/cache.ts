import { buildScopedKey } from "@reintersect/effect/services/redis";

export const orgAndMemberCacheKey = (organizationId: string, userId: string) =>
  `${buildScopedKey("reintersect::{orgForUser}")}::${organizationId}::${userId}`;
