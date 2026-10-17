import type { DrizzleService } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import {
  buildScopedKey,
  Drizzle,
  makeRedisKeyValueStoreKey,
  RedisClientService,
  RedisKeyValueStoreLayer,
} from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { makeOrgAndMemberCache, OrgMiddlewareImpl } from "#middleware/org/implementation";

vi.mock("#services/index", () => ({
  BetterAuth: class BetterAuth {},
}));

const org = {
  id: "org-1",
  name: "Test Org",
};

const session = {
  userId: "user-1",
  activeOrganizationId: org.id,
};

const user = {
  id: "user-1",
  email: "test@example.com",
  firstName: "Test",
  lastName: "User",
  image: null,
};

const member = {
  id: "member-1",
  role: "owner",
  userId: user.id,
  organizationId: org.id,
  subtitle: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

const secondSession = {
  userId: "user-2",
  activeOrganizationId: org.id,
};

const secondUser = {
  id: "user-2",
  email: "second@example.com",
  firstName: "Second",
  lastName: "User",
  image: null,
};

const secondMember = {
  id: "member-2",
  role: "member",
  userId: secondUser.id,
  organizationId: org.id,
  subtitle: null,
  createdAt: new Date("2026-01-02T00:00:00.000Z"),
};

const TestLayer = Layer.mergeAll(
  RedisTestLayer,
  RedisKeyValueStoreLayer.pipe(Layer.provide(RedisTestLayer)),
);

const createDb = (execute: ReturnType<typeof vi.fn>) =>
  ({
    query: {
      Organization: {
        findFirst: () => ({
          prepare: () => ({ execute }),
        }),
      },
    },
  }) as unknown as DrizzleService;

const authMiddlewareOf = (sessionAndUser: { session: typeof session; user: typeof user }) =>
  (() => Effect.succeed(sessionAndUser)) as unknown as Parameters<typeof OrgMiddlewareImpl>[0];

describe("OrgMiddlewareImpl", () => {
  it.effect(
    "serves a repeated org lookup from the in-process cache",
    Effect.fn(function* () {
      const execute = vi.fn(() => Effect.succeed({ ...org, members: [member] }));
      const redis = yield* RedisClientService;

      const cache = yield* makeOrgAndMemberCache.pipe(
        Effect.provideService(Drizzle, createDb(execute)),
      );
      const middleware = OrgMiddlewareImpl(authMiddlewareOf({ session, user }), (key) =>
        cache.get(key),
      );

      const cacheKey = makeRedisKeyValueStoreKey(
        `${buildScopedKey("reintersect::{orgForUser}")}::${org.id}::${user.id}`,
      );

      const first = yield* middleware();
      const cachedInRedis = yield* redis.has(cacheKey);

      yield* redis.delete(cacheKey);

      const second = yield* middleware();

      expect(first.member.id).toBe(member.id);
      expect(cachedInRedis).toBe(true);
      expect(yield* redis.has(cacheKey)).toBe(false);
      expect(second.member.id).toBe(member.id);
      expect(execute).toHaveBeenCalledTimes(1);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "keeps a separate cache entry for every member of the organization",
    Effect.fn(function* () {
      const execute = vi.fn((args: { userId: string }) =>
        Effect.succeed({
          ...org,
          members: [args.userId === user.id ? member : secondMember],
        }),
      );

      const cache = yield* makeOrgAndMemberCache.pipe(
        Effect.provideService(Drizzle, createDb(execute)),
      );
      const resolve = (key: Parameters<typeof cache.get>[0]) => cache.get(key);
      const secondAuth = authMiddlewareOf({ session: secondSession, user: secondUser });

      const first = yield* OrgMiddlewareImpl(authMiddlewareOf({ session, user }), resolve)();
      const second = yield* OrgMiddlewareImpl(secondAuth, resolve)();

      expect(first.member.id).toBe(member.id);
      expect(second.member.id).toBe(secondMember.id);
      expect(execute).toHaveBeenCalledTimes(2);
    }, Effect.provide(TestLayer)),
  );
});
