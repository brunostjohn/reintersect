import type { Member, Prisma } from "@reintersect/database/generatedClient";

export const ensureMemberActor = (
  db: Prisma.TransactionClient,
  member: Pick<Member, "createdAt" | "id">,
) =>
  db.actor.upsert({
    where: { id: member.id },
    create: { id: member.id, kind: "member", memberId: member.id, createdAt: member.createdAt },
    update: {},
  });
