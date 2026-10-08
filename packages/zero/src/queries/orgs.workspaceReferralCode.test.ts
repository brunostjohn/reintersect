import { describe, expect, it } from "@effect/vitest";
import {
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { orgQueries } from "#queries/orgs";

const FABIA_CTX = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

interface SeedReferralCodeOptions {
  readonly organizationId: string;
  readonly code: string;
}

const seedReferralCode = Effect.fn("test.seedReferralCode")(function* ({
  organizationId,
  code,
}: SeedReferralCodeOptions) {
  const db = yield* PrismaService;

  yield* db.inviteCode.upsert({
    where: { organizationId },
    create: { code, organizationId, maxUses: 3 },
    update: { code, maxUses: 3, useCount: 0, expiresAt: null, revokedAt: null },
  });
});

const seedAdminCode = Effect.fn("test.seedAdminCode")(function* () {
  const db = yield* PrismaService;

  yield* db.inviteCode.create({ data: { code: "ADMINCODE1", maxUses: 1 } });
});

const referralCode = (ctx: typeof FABIA_CTX) =>
  runZQL(orgQueries.workspaceReferralCode.fn({ args: undefined, ctx }));

describe("orgs.workspaceReferralCode", () => {
  it.effect(
    "gives a member their own workspace's referral code",
    Effect.fn(
      function* () {
        yield* seedAdminCode();
        yield* seedReferralCode({ organizationId: REINTERSECT_ORG_ID, code: "REINCODE" });
        yield* seedReferralCode({ organizationId: SANDBOX_ORG_ID, code: "SANDCODE" });

        const row = yield* referralCode(FABIA_CTX);

        expect(row?.code).toBe("REINCODE");
        expect(row?.organizationId).toBe(REINTERSECT_ORG_ID);
        expect(row?.maxUses).toBe(3);
        expect(row?.useCount).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nothing when the workspace has no referral code",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.inviteCode.deleteMany({ where: { organizationId: REINTERSECT_ORG_ID } });
        yield* seedAdminCode();

        expect(yield* referralCode(FABIA_CTX)).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "hides another workspace's code and the code of a workspace the member left",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedReferralCode({ organizationId: REINTERSECT_ORG_ID, code: "REINCODE" });
        yield* seedReferralCode({ organizationId: SANDBOX_ORG_ID, code: "SANDCODE" });

        expect(yield* referralCode({ ...FABIA_CTX, orgId: SANDBOX_ORG_ID })).toBeUndefined();

        yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });

        expect(yield* referralCode(FABIA_CTX)).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
