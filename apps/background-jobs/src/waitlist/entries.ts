import type { Prisma } from "@reintersect/database";
import { Array } from "effect";

export const ENTRY_SELECT = {
  id: true,
  email: true,
  name: true,
  source: true,
  userId: true,
  createdAt: true,
  accepted: true,
  acceptedAt: true,
  approvedVia: true,
  approvedBy: true,
  youreInSentAt: true,
  inviteCode: { select: { code: true } },
  user: {
    select: {
      members: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { role: true, organization: { select: { id: true, name: true, slug: true } } },
      },
    },
  },
} as const satisfies Prisma.WaitlistSelect;

export type EntryRow = Prisma.WaitlistGetPayload<{ select: typeof ENTRY_SELECT }>;

export const toEntry = (row: EntryRow) => ({
  id: row.id,
  email: row.email,
  name: row.name,
  source: row.source,
  hasAccount: row.userId !== null,
  createdAt: row.createdAt,
  accepted: row.accepted,
  acceptedAt: row.acceptedAt,
  approvedVia: row.approvedVia,
  approvedBy: row.approvedBy,
  code: row.inviteCode?.code ?? null,
  youreInSentAt: row.youreInSentAt,
  workspaces: Array.map(row.user?.members ?? [], ({ role, organization }) => ({
    ...organization,
    role,
  })),
});
