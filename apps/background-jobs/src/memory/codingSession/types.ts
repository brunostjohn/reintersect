import type { Prisma } from "@reintersect/database";

export const CODING_SESSION_SELECT = {
  id: true,
  organizationId: true,
  memberId: true,
  branch: true,
  extractedThroughSeq: true,
  repositoryId: true,
  repositoryFullName: true,
  member: { select: { userId: true, timeZone: true } },
} satisfies Prisma.AgentCodingSessionSelect;

export type MemoryCodingSession = Prisma.AgentCodingSessionGetPayload<{
  select: typeof CODING_SESSION_SELECT;
}>;

export const CODING_SESSION_EVENT_SELECT = {
  id: true,
  seq: true,
  role: true,
  text: true,
  observedAt: true,
} satisfies Prisma.AgentCodingSessionEventSelect;

export type MemoryCodingSessionEvent = Prisma.AgentCodingSessionEventGetPayload<{
  select: typeof CODING_SESSION_EVENT_SELECT;
}>;
