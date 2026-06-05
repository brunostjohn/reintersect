import type { PrismaService } from "@reintersect/database";
import type { UserOrUserId } from "@/services/marketing/types";
import { Effect } from "effect";

/**
 * Resolves a user from either an inline `user` object or a `userId`, fetching
 * from the database only when the caller passed an id. Centralises the
 * discriminated-union narrowing so marketing operations never cast `opts` to
 * `{ user: UserLike }`.
 */
export const resolveUser = (opts: UserOrUserId, db: PrismaService) =>
  "user" in opts
    ? Effect.succeed(opts.user)
    : db.user.findUniqueOrThrow({ where: { id: opts.userId } });
