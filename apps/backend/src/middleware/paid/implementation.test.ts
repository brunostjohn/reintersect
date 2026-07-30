import type { Headers as EffectHeaders } from "@effect/platform";
import type { DrizzleService } from "@reintersect/effect/services";
import type { OrgMiddlewareImpl } from "#middleware/org/implementation";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { RedisClientService, RedisKeyValueStoreLayer } from "@reintersect/effect/services";
import { RedisTest, RedisTestLayer } from "@reintersect/effect/test";
import { Duration, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { getPaidCacheExpiry, PaidMiddlewareImpl } from "#middleware/paid/implementation";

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
      const db = createDb(executeSubscriptionLookup);
      const redis = yield* RedisClientService;
      const kv = yield* KeyValueStore.KeyValueStore;
      const redisTest = yield* RedisTest;
      let currentSession = session;
      let currentUser = user;
      let currentMember = member;

      const orgMiddleware = Effect.fn("test.orgMiddleware")(
        (_args: { headers?: EffectHeaders.Headers } = {}) =>
          Effect.succeed({
            org,
            member: currentMember,
            session: currentSession,
            user: currentUser,
          }),
      ) as ReturnType<typeof OrgMiddlewareImpl>;

      const paidMiddleware = PaidMiddlewareImpl(db, redis, kv, orgMiddleware);
      const cacheKey = `reintersect::{key-value-store}::reintersect::{paid}::${org.id}`;

      const first = yield* paidMiddleware();
      currentSession = secondSession;
      currentUser = secondUser;
      currentMember = secondMember;
      const second = yield* paidMiddleware();
      const redisStore = yield* redisTest.getStore;
      const cachedValue = redisStore.get(cacheKey)?.value;
      const cached = typeof cachedValue === "string" ? JSON.parse(cachedValue) : null;

      expect(first.org.id).toBe(org.id);
      expect(first.user.id).toBe(user.id);
      expect(first.member.id).toBe(member.id);
      expect(second.org.id).toBe(org.id);
      expect(second.user.id).toBe(secondUser.id);
      expect(second.member.id).toBe(secondMember.id);
      expect(executeSubscriptionLookup).toHaveBeenCalledTimes(1);
      expect(redisStore.has(cacheKey)).toBe(true);
      expect(redisStore.has(`reintersect::{paid}::${org.id}`)).toBe(false);
      expect(redisStore.has(`reintersect::paid::${org.id}`)).toBe(false);
      expect(typeof cachedValue).toBe("string");
      expect(cached).toStrictEqual({ paid: true });
    }, Effect.provide(TestLayer)),
  );
});
