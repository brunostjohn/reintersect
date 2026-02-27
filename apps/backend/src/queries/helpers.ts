import type { Query } from "@reintersect/database/zero";
import type { Schema } from "@/zero";

/**
 * Query helper to filter users that have both firstName and lastName set.
 * Use with whereExists("user", userHasName) or as a callback in related("user", userHasName)
 */
export const userHasName = <T extends Query<"user", Schema>>(q: T) =>
  q.where("firstName", "!=", "null").where("lastName", "!=", "null");

/**
 * Query helper to filter active members (not deactivated) that have a user with a name.
 * Use with whereExists("member", activeMemberWithName) or similar member relationships
 */
export const activeMemberWithName = <T extends Query<"member", Schema>>(q: T) =>
  q.where("deactivated", "=", false).whereExists("user", userHasName);
