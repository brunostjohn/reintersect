import type { PrismaClient } from "@reintersect/database/generatedClient";
import { createHash } from "node:crypto";

const REFERRAL_CODE_MAX_USES = 3;

const REFERRAL_CODE_LENGTH = 8;

const GRANDFATHERED_AT = new Date("2026-01-18T00:00:00.000Z");

const referralCodeFor = (organizationId: string) =>
  createHash("md5")
    .update(organizationId)
    .digest("hex")
    .slice(0, REFERRAL_CODE_LENGTH)
    .toUpperCase();

export const seedWorkspaceAccess = async (db: PrismaClient) => {
  const organizations = await db.organization.findMany({ select: { id: true } });

  await db.inviteCode.createMany({
    data: organizations.map(({ id }) => ({
      code: referralCodeFor(id),
      organizationId: id,
      maxUses: REFERRAL_CODE_MAX_USES,
    })),
    skipDuplicates: true,
  });

  const owners = await db.user.findMany({
    where: { members: { some: { role: { contains: "owner" } } } },
    select: { id: true, email: true, name: true },
  });

  await db.$transaction(
    owners.map(({ id, email, name }) => {
      const approval = {
        accepted: true,
        acceptedAt: GRANDFATHERED_AT,
        approvedVia: "grandfathered" as const,
        userId: id,
      };

      return db.waitlist.upsert({
        where: { email: email.toLowerCase() },
        create: { ...approval, email: email.toLowerCase(), source: "app", name },
        update: approval,
      });
    }),
  );
};
