import type { Headers as EffectHeaders } from "@effect/platform";
import type { DrizzleService } from "@reintersect/effect/services";
import type { OrgMiddlewareImpl } from "#middleware/org/implementation";
import { describe, expect, it } from "@effect/vitest";
import { Drizzle, RedisClientService, RedisKeyValueStoreLayer } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Duration, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import {
  getPaidCacheExpiry,
  makePaidCache,
  PaidMiddlewareImpl,
} from "#middleware/paid/implementation";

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

const createDb = (executeSubscriptionLookup: ReturnType<typeof vi.fn>) =>
  ({
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: () => ({
            limit: () => ({
              prepare: () => ({
                execute: executeSubscriptionLookup,
              }),
            }),
          }),
        }),
      }),
    }),
  }) as unknown as DrizzleService;

interface OrgMiddlewareContext {
  readonly member: typeof member;
  readonly session: typeof session;
  readonly user: typeof user;
}

const orgMiddlewareOf = (context: OrgMiddlewareContext) =>
  Effect.fn("test.orgMiddleware")((_args: { headers?: EffectHeaders.Headers } = {}) =>
    Effect.succeed({ org, ...context }),
  ) as ReturnType<typeof OrgMiddlewareImpl>;

describe("PaidMiddlewareImpl", () => {
  it("caps trial paid cache expiry at the trial boundary", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-15T00:00:00.000Z"));

    const expiry = getPaidCacheExpiry({
      status: "trialing",
      trialEnd: new Date("2026-01-15T00:30:00.000Z"),
    });

    expect(Option.isSome(expiry) ? Duration.toMillis(expiry.value) : null).toBe(
      Duration.toMillis(Duration.minutes(30)),
    );

    vi.useRealTimers();
  });

  it("does not cache a trial that expires before the cache write", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-15T00:00:00.000Z"));

    expect(
      Option.isNone(
        getPaidCacheExpiry({
          status: "trialing",
          trialEnd: new Date("2026-01-14T23:59:59.000Z"),
        }),
      ),
    ).toBe(true);

    vi.useRealTimers();
  });

  it.effect(
    "caches only paid status and keeps request user context fresh",
    Effect.fn(function* () {
      const executeSubscriptionLookup = vi.fn(() =>
        Effect.succeed([{ id: "subscription-1", referenceId: org.id }]),
      );
      const redis = yield* RedisClientService;

      const cache = yield* makePaidCache.pipe(
        Effect.provideService(Drizzle, createDb(executeSubscriptionLookup)),
      );
      const isPaid = (orgId: string) => cache.getEither(orgId);
      const cacheKey = `reintersect::{key-value-store}::reintersect::{paid}::${org.id}`;

      const first = yield* PaidMiddlewareImpl({
        isPaid,
        orgMiddleware: orgMiddlewareOf({ member, session, user }),
      })();
      const second = yield* PaidMiddlewareImpl({
        isPaid,
        orgMiddleware: orgMiddlewareOf({
          member: secondMember,
          session: secondSession,
          user: secondUser,
        }),
      })();
      const cachedValue = yield* redis.get(cacheKey);
      const legacyCached = yield* redis.has(`reintersect::{paid}::${org.id}`);
      const unscopedCached = yield* redis.has(`reintersect::paid::${org.id}`);
      const cached = cachedValue === null ? null : JSON.parse(cachedValue);

      expect(first.org.id).toBe(org.id);
      expect(first.user.id).toBe(user.id);
      expect(first.member.id).toBe(member.id);
      expect(second.org.id).toBe(org.id);
      expect(second.user.id).toBe(secondUser.id);
      expect(second.member.id).toBe(secondMember.id);
      expect(executeSubscriptionLookup).toHaveBeenCalledTimes(1);
      expect(yield* redis.has(cacheKey)).toBe(true);
      expect(legacyCached).toBe(false);
      expect(unscopedCached).toBe(false);
      expect(typeof cachedValue).toBe("string");
      expect(cached).toStrictEqual({ paid: true });
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "serves a repeated paid check from the in-process cache",
    Effect.fn(function* () {
      const executeSubscriptionLookup = vi.fn(() =>
        Effect.succeed([{ id: "subscription-1", referenceId: org.id }]),
      );
      const redis = yield* RedisClientService;

      const cache = yield* makePaidCache.pipe(
        Effect.provideService(Drizzle, createDb(executeSubscriptionLookup)),
      );
      const paidMiddleware = PaidMiddlewareImpl({
        isPaid: (orgId) => cache.getEither(orgId),
        orgMiddleware: orgMiddlewareOf({ member, session, user }),
      });
      const cacheKey = `reintersect::{key-value-store}::reintersect::{paid}::${org.id}`;

      const first = yield* paidMiddleware();
      const cachedInRedis = yield* redis.has(cacheKey);

      yield* redis.delete(cacheKey);

      const second = yield* paidMiddleware();

      expect(first.paid).toBe(true);
      expect(cachedInRedis).toBe(true);
      expect(yield* redis.has(cacheKey)).toBe(false);
      expect(second.paid).toBe(true);
      expect(executeSubscriptionLookup).toHaveBeenCalledTimes(1);
    }, Effect.provide(TestLayer)),
  );
});
