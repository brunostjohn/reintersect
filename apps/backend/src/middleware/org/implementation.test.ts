import type { DrizzleService } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import {
  Drizzle,
  makeRedisKeyValueStoreKey,
  RedisClientService,
  RedisKeyValueStoreLayer,
} from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Effect, Layer, TestClock } from "effect";
import { vi } from "vitest";
import { orgAndMemberCacheKey } from "#middleware/org/cache";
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
  deactivated: false,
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
  deactivated: false,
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
    "reloads an invalidated role after the short in-process cache expires",
    Effect.fn(function* () {
      const execute = vi
        .fn(() => Effect.succeed({ ...org, members: [{ ...member, role: "admin" }] }))
        .mockReturnValueOnce(Effect.succeed({ ...org, members: [{ ...member, role: "member" }] }));
      const redis = yield* RedisClientService;

      const cache = yield* makeOrgAndMemberCache.pipe(
        Effect.provideService(Drizzle, createDb(execute)),
      );
      const middleware = OrgMiddlewareImpl(authMiddlewareOf({ session, user }), (key) =>
        cache.get(key),
      );

      const cacheKey = makeRedisKeyValueStoreKey(orgAndMemberCacheKey(org.id, user.id));

      const first = yield* middleware();
      const cachedInRedis = yield* redis.has(cacheKey);

      const otherCache = yield* makeOrgAndMemberCache.pipe(
        Effect.provideService(Drizzle, createDb(execute)),
      );
      const otherMiddleware = OrgMiddlewareImpl(authMiddlewareOf({ session, user }), (key) =>
        otherCache.get(key),
      );

      expect((yield* otherMiddleware()).member.role).toBe("member");
      expect(execute).toHaveBeenCalledTimes(1);

      yield* redis.delete(cacheKey);

      expect(yield* redis.has(cacheKey)).toBe(false);

      expect((yield* middleware()).member.role).toBe("member");
      expect((yield* otherMiddleware()).member.role).toBe("member");

      yield* TestClock.adjust("31 seconds");

      const second = yield* middleware();
      const other = yield* otherMiddleware();

      expect(first.member.id).toBe(member.id);
      expect(cachedInRedis).toBe(true);
      expect(first.member.role).toBe("member");
      expect(second.member.role).toBe("admin");
      expect(other.member.role).toBe("admin");
      expect(execute).toHaveBeenCalledTimes(2);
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

  it.effect(
    "ignores a cached organization that belongs to another member",
    Effect.fn(function* () {
      const execute = vi.fn(() => Effect.succeed({ ...org, members: [member] }));
      const redis = yield* RedisClientService;

      yield* redis.set(
        makeRedisKeyValueStoreKey(orgAndMemberCacheKey(org.id, user.id)),
        JSON.stringify({ org, member: secondMember, session: secondSession, user: secondUser }),
      );
      const cache = yield* makeOrgAndMemberCache.pipe(
        Effect.provideService(Drizzle, createDb(execute)),
      );

      const found = yield* OrgMiddlewareImpl(authMiddlewareOf({ session, user }), (key) =>
        cache.get(key),
      )();

      expect(found.member.id).toBe(member.id);
      expect(found.user.id).toBe(user.id);
      expect(execute).toHaveBeenCalledTimes(1);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "rejects a deactivated member exactly like a non-member and caches neither",
    Effect.fn(function* () {
      const execute = vi
        .fn(() => Effect.succeed({ ...org, members: [{ ...member, deactivated: true }] }))
        .mockReturnValueOnce(Effect.succeed({ ...org, members: [] }));
      const redis = yield* RedisClientService;

      const cache = yield* makeOrgAndMemberCache.pipe(
        Effect.provideService(Drizzle, createDb(execute)),
      );
      const middleware = OrgMiddlewareImpl(authMiddlewareOf({ session, user }), (key) =>
        cache.get(key),
      );

      const nonMember = yield* middleware().pipe(Effect.flip);

      yield* TestClock.adjust("1 second");

      const deactivated = yield* middleware().pipe(Effect.flip);

      expect(nonMember._tag).toBe("UnauthorizedError");
      expect(deactivated).toMatchObject({ _tag: nonMember._tag, message: nonMember.message });
      expect(
        yield* redis.has(makeRedisKeyValueStoreKey(orgAndMemberCacheKey(org.id, user.id))),
      ).toBe(false);
      expect(execute).toHaveBeenCalledTimes(2);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "rejects a removed member once removal evicts their cached membership",
    Effect.fn(function* () {
      const execute = vi
        .fn(() => Effect.succeed({ ...org, members: [{ ...member, deactivated: true }] }))
        .mockReturnValueOnce(Effect.succeed({ ...org, members: [member] }));
      const redis = yield* RedisClientService;

      const cacheKey = makeRedisKeyValueStoreKey(orgAndMemberCacheKey(org.id, user.id));
      const cache = yield* makeOrgAndMemberCache.pipe(
        Effect.provideService(Drizzle, createDb(execute)),
      );
      const otherCache = yield* makeOrgAndMemberCache.pipe(
        Effect.provideService(Drizzle, createDb(execute)),
      );
      const middleware = OrgMiddlewareImpl(authMiddlewareOf({ session, user }), (key) =>
        cache.get(key),
      );
      const otherMiddleware = OrgMiddlewareImpl(authMiddlewareOf({ session, user }), (key) =>
        otherCache.get(key),
      );

      const active = yield* middleware();

      yield* redis.delete(cacheKey);

      const otherReplica = yield* otherMiddleware().pipe(Effect.flip);

      yield* TestClock.adjust("31 seconds");

      const sameReplica = yield* middleware().pipe(Effect.flip);

      expect(active.member.id).toBe(member.id);
      expect(otherReplica._tag).toBe("UnauthorizedError");
      expect(sameReplica._tag).toBe("UnauthorizedError");
      expect(yield* redis.has(cacheKey)).toBe(false);
      expect(execute).toHaveBeenCalledTimes(3);
    }, Effect.provide(TestLayer)),
  );
});
