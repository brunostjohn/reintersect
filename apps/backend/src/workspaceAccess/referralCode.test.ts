import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Random } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { ensureReferralCode } from "./referralCode";
import { seedUser, seedWorkspace } from "./testFixtures";

const TestLayer = createServerTestLayer({ seed: true });

const GENERATED_CODE = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/u;

const seedOrganization = Effect.gen(function* () {
  const ownerId = yield* seedUser("owner@acme.com");

  return yield* seedWorkspace(ownerId);
});

const referralCodes = (organizationId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.inviteCode.findMany({
      where: { organizationId },
      select: { code: true, maxUses: true, useCount: true },
    }),
  );

describe("ensureReferralCode", () => {
  it.effect("creates a three-use referral code for a new workspace", () =>
    Effect.gen(function* () {
      const organizationId = yield* seedOrganization;

      yield* ensureReferralCode(organizationId);

      const codes = yield* referralCodes(organizationId);

      expect(codes).toHaveLength(1);
      expect(codes[0]).toMatchObject({ maxUses: 3, useCount: 0 });
      expect(codes[0]?.code).toMatch(GENERATED_CODE);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps the existing code when called again, even concurrently", () =>
    Effect.gen(function* () {
      const organizationId = yield* seedOrganization;

      yield* ensureReferralCode(organizationId);

      const [first] = yield* referralCodes(organizationId);

      yield* Effect.all([ensureReferralCode(organizationId), ensureReferralCode(organizationId)], {
        concurrency: "unbounded",
      });

      expect(yield* referralCodes(organizationId)).toStrictEqual([first]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("settles on one code when two creations race for the same workspace", () =>
    Effect.gen(function* () {
      const organizationId = yield* seedOrganization;

      yield* Effect.all([ensureReferralCode(organizationId), ensureReferralCode(organizationId)], {
        concurrency: "unbounded",
      });

      expect(yield* referralCodes(organizationId)).toHaveLength(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("draws a fresh code once when the first one is already taken", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const organizationId = yield* seedOrganization;

      yield* db.inviteCode.create({ data: { code: "22222222", maxUses: 1 } });
      yield* ensureReferralCode(organizationId).pipe(
        Effect.withRandom(Random.fixed([...Array.replicate(0, 8), ...Array.replicate(1, 8)])),
      );

      expect(yield* referralCodes(organizationId)).toStrictEqual([
        { code: "33333333", maxUses: 3, useCount: 0 },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
