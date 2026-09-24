import type { AgentMemoryKind, AgentMemoryScopeKind } from "@reintersect/database";
import { randomBytes } from "node:crypto";
import { createId } from "@paralleldrive/cuid2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

export type AgentMemoryProvenanceSeed =
  | { conversationId: string; userMessageId?: string }
  | { postId: string };

export interface AgentMemoryScopeSeed {
  organizationId: string;
  scopeKind: Exclude<AgentMemoryScopeKind, "repository">;
  memberId?: string;
  teamId?: string;
}

export interface AgentMemorySeed extends AgentMemoryScopeSeed {
  kind: AgentMemoryKind;
  text: string;
  provenance?: AgentMemoryProvenanceSeed;
}

export interface AgentMemoryProfileSeed extends AgentMemoryScopeSeed {
  summary: string;
}

const scopeKeyFor = ({ scopeKind, organizationId, memberId, teamId }: AgentMemoryScopeSeed) => {
  const scopeId = { member: memberId, circle: teamId, workspace: organizationId }[scopeKind];

  if (scopeId === undefined) throw new Error(`Seeded ${scopeKind} memory without its scope id`);

  return `${scopeKind}:${scopeId}`;
};

export const seedAgentMemory = async (seed: AgentMemorySeed) => {
  const memory = await prisma.agentMemory.create({
    data: {
      id: createId(),
      organizationId: seed.organizationId,
      scopeKind: seed.scopeKind,
      scopeKey: scopeKeyFor(seed),
      memberId: seed.memberId ?? null,
      teamId: seed.teamId ?? null,
      kind: seed.kind,
      text: seed.text,
      contentHash: randomBytes(16).toString("hex"),
      extractionVersion: "e2e",
    },
    select: { id: true },
  });

  if (seed.provenance === undefined) return memory.id;

  const observedAt = new Date();

  const source =
    "postId" in seed.provenance
      ? {
          sourceKind: "post" as const,
          sourceKey: `post:${seed.provenance.postId}:${memory.id}`,
          postId: seed.provenance.postId,
        }
      : {
          sourceKind: "agentConversation" as const,
          sourceKey: `agentConversation:${seed.provenance.conversationId}:${memory.id}`,
          conversationId: seed.provenance.conversationId,
          userMessageId: seed.provenance.userMessageId ?? null,
        };

  await prisma.agentMemoryProvenance.create({
    data: {
      id: createId(),
      memoryId: memory.id,
      ...source,
      observedAt,
      createdAt: observedAt,
    },
  });

  return memory.id;
};

export const seedAgentMemoryProfile = async (seed: AgentMemoryProfileSeed) => {
  const scopeKey = scopeKeyFor(seed);
  const summarizedAt = new Date();

  await prisma.agentMemoryScopeProfile.deleteMany({
    where: { organizationId: seed.organizationId, scopeKey },
  });

  const profile = await prisma.agentMemoryScopeProfile.create({
    data: {
      id: createId(),
      organizationId: seed.organizationId,
      scopeKind: seed.scopeKind,
      scopeKey,
      memberId: seed.memberId ?? null,
      teamId: seed.teamId ?? null,
      summary: seed.summary,
      summaryKind: "model",
      summaryVersion: "e2e",
      factsRevision: 1,
      summarizedRevision: 1,
      summarizedAt,
    },
    select: { id: true },
  });

  return profile.id;
};

export const cleanupAgentMemory = async (ids: readonly string[]) => {
  await prisma.agentMemory.deleteMany({ where: { id: { in: [...ids] } } });
};

export const cleanupAgentMemoryProfiles = async (ids: readonly string[]) => {
  await prisma.agentMemoryScopeProfile.deleteMany({ where: { id: { in: [...ids] } } });
};

export const latestUserMessageId = async (conversationId: string) => {
  const message = await prisma.memberAgentConversationUserMessage.findFirstOrThrow({
    where: { conversationId },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

  return message.id;
};
