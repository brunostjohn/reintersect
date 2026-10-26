import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Array, ConfigProvider, Duration, Effect, Either, Exit, Option, TestClock } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { InviteCodeInvalidError } from "#errors/index";
import { redeemInviteCode } from "./redeem";
import { seedUser, seedWorkspace } from "./testFixtures";

const TestLayer = createServerTestLayer({ seed: true });

const NOW = Date.parse("2026-10-07T12:00:00.000Z");

const EMAIL = "ana@gmail.com";

interface SeedCodeOptions {
  readonly code: string;
  readonly maxUses?: number | null;
  readonly organizationId?: string;
  readonly expiresAt?: Date;
  readonly revokedAt?: Date;
}

const seedCode = ({ maxUses = 5, ...data }: SeedCodeOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.inviteCode.create({ data: { ...data, maxUses }, select: { id: true } }),
  );

const useCount = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.inviteCode
      .findUniqueOrThrow({ where: { id }, select: { useCount: true } })
      .pipe(Effect.map((row) => row.useCount)),
  );

const waitlistRow = (email: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.waitlist.findUnique({
      where: { email },
      select: {
        id: true,
        accepted: true,
        acceptedAt: true,
        approvedVia: true,
        inviteCodeId: true,
        userId: true,
        source: true,
        name: true,
        createdAt: true,
      },
    }),
  );

const rejection = (reason: InviteCodeInvalidError["reason"]) =>
  Exit.fail(new InviteCodeInvalidError({ reason }));

describe("redeemInviteCode", () => {
  it.effect("accepts 1337 repeatedly in local development without a seeded code", () =>
    Effect.gen(function* () {
      const userId = yield* seedUser(EMAIL);
      const redeem = redeemInviteCode({ userId, email: EMAIL, rawCode: "1337" }).pipe(
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["APP_STAGE", "local-dev"]]))),
      );
      const first = yield* redeem;
      const second = yield* redeem;

      expect(second.inviteCodeId).toBe(first.inviteCodeId);
      expect(yield* useCount(first.inviteCodeId)).toBe(2);
      expect(yield* waitlistRow(EMAIL)).toMatchObject({ accepted: true, userId });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("rejects 1337 outside local development even when the code exists", () =>
    Effect.gen(function* () {
      const userId = yield* seedUser(EMAIL);
      const { id } = yield* seedCode({ code: "1337", maxUses: null });

      for (const stage of ["production", "dev", "test", ""]) {
        expect(
          yield* redeemInviteCode({ userId, email: EMAIL, rawCode: "1337" }).pipe(
            Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["APP_STAGE", stage]]))),
            Effect.exit,
          ),
        ).toStrictEqual(rejection("not_found"));
      }

      expect(yield* useCount(id)).toBe(0);
      expect(yield* waitlistRow(EMAIL)).toBeNull();
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("approves the person with an admin code and records the redemption", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const scheduled = yield* BackgroundJobsTest;

      yield* TestClock.setTime(NOW);

      const userId = yield* seedUser(EMAIL);
      const { id: inviteCodeId } = yield* seedCode({ code: "K7QF2MXP" });

      const redemption = yield* redeemInviteCode({
        userId,
        email: "Ana@Gmail.com",
        rawCode: " k7qf-2mxp ",
      });
      const row = yield* waitlistRow(EMAIL);

      expect(redemption).toStrictEqual({
        via: "invite_code",
        inviteCodeId,
        organizationId: Option.none(),
      });
      expect(yield* useCount(inviteCodeId)).toBe(1);
      expect(row).toMatchObject({
        accepted: true,
        acceptedAt: new Date(NOW),
        approvedVia: "invite_code",
        inviteCodeId,
        userId,
        source: "app",
        name: "Ana Ruiz",
      });
      expect(yield* scheduled.getScheduledJobs).toStrictEqual([
        expect.objectContaining({
          jobId: "post-waitlist-stream-event",
          idempotencyKey: `waitlist:${row?.id}:approved:${NOW}`,
          payload: {
            waitlistId: row?.id,
            event: { _tag: "approved", via: "invite_code", code: "K7QF2MXP" },
          },
        }),
      ]);
      expect(yield* posthog.getCapturedEvents).toMatchObject([
        {
          event: "invite_code_redeemed",
          distinctId: userId,
          properties: { code_kind: "admin" },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps a landing sign-up's place in line when its code is redeemed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const createdAt = new Date("2026-01-01T00:00:00.000Z");
      const userId = yield* seedUser(EMAIL);

      yield* seedCode({ code: "K7QF2MXP" });
      yield* db.waitlist.create({ data: { email: EMAIL, createdAt } });
      yield* redeemInviteCode({ userId, email: EMAIL, rawCode: "K7QF2MXP" });

      expect(yield* waitlistRow(EMAIL)).toMatchObject({
        accepted: true,
        approvedVia: "invite_code",
        userId,
        source: "landing",
        createdAt,
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("approves the person with another workspace's referral code", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const scheduled = yield* BackgroundJobsTest;

      const ownerId = yield* seedUser("owner@acme.com");
      const organizationId = yield* seedWorkspace(ownerId);
      const userId = yield* seedUser(EMAIL);
      const { id: inviteCodeId } = yield* seedCode({
        code: "ACMEREF1",
        maxUses: 3,
        organizationId,
      });

      const redemption = yield* redeemInviteCode({ userId, email: EMAIL, rawCode: "acmeref1" });

      expect(redemption).toStrictEqual({
        via: "referral",
        inviteCodeId,
        organizationId: Option.some(organizationId),
      });
      expect(yield* waitlistRow(EMAIL)).toMatchObject({ approvedVia: "referral", inviteCodeId });
      expect(yield* scheduled.getScheduledJobs).toMatchObject([
        {
          payload: { event: { _tag: "approved", via: "referral", referringWorkspaceName: "Acme" } },
        },
      ]);
      expect(yield* posthog.getCapturedEvents).toMatchObject([
        {
          event: "invite_code_redeemed",
          distinctId: userId,
          properties: { code_kind: "referral", referring_workspace_id: organizationId },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses a referral code from the person's own workspace", () =>
    Effect.gen(function* () {
      const scheduled = yield* BackgroundJobsTest;

      const ownerId = yield* seedUser("owner@acme.com");
      const organizationId = yield* seedWorkspace(ownerId);
      const { id } = yield* seedCode({ code: "ACMEREF1", maxUses: 3, organizationId });

      expect(
        yield* Effect.exit(
          redeemInviteCode({ userId: ownerId, email: "owner@acme.com", rawCode: "ACMEREF1" }),
        ),
      ).toStrictEqual(rejection("own_workspace"));
      expect(yield* useCount(id)).toBe(0);
      expect(yield* waitlistRow("owner@acme.com")).toBeNull();
      expect(yield* scheduled.getScheduledJobs).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("lets only one of two simultaneous redemptions use a single-use code", () =>
    Effect.gen(function* () {
      const first = yield* seedUser("first@gmail.com");
      const second = yield* seedUser("second@gmail.com");
      const { id } = yield* seedCode({ code: "ONCEONLY", maxUses: 1 });

      const results = yield* Effect.all(
        [
          redeemInviteCode({ userId: first, email: "first@gmail.com", rawCode: "ONCEONLY" }),
          redeemInviteCode({ userId: second, email: "second@gmail.com", rawCode: "ONCEONLY" }),
        ],
        { concurrency: "unbounded", mode: "either" },
      );

      expect(Array.filter(results, Either.isRight)).toHaveLength(1);
      expect(Array.getLefts(results)).toStrictEqual([
        new InviteCodeInvalidError({ reason: "used_up" }),
      ]);
      expect(yield* useCount(id)).toBe(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses an expired code", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const userId = yield* seedUser(EMAIL);
      const { id } = yield* seedCode({
        code: "LATECODE",
        expiresAt: new Date(NOW - Duration.toMillis(Duration.days(1))),
      });

      expect(
        yield* Effect.exit(redeemInviteCode({ userId, email: EMAIL, rawCode: "LATECODE" })),
      ).toStrictEqual(rejection("expired"));
      expect(yield* useCount(id)).toBe(0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("treats a revoked, unknown or malformed code as not found", () =>
    Effect.gen(function* () {
      const userId = yield* seedUser(EMAIL);

      yield* seedCode({ code: "REVOKED1", revokedAt: new Date(NOW) });

      for (const rawCode of ["REVOKED1", "NOSUCHCODE", "a-b"]) {
        expect(
          yield* Effect.exit(redeemInviteCode({ userId, email: EMAIL, rawCode })),
        ).toStrictEqual(rejection("not_found"));
      }

      expect(yield* waitlistRow(EMAIL)).toBeNull();
    }).pipe(Effect.provide(TestLayer)),
  );
});
