import type { AgentMemoryKind } from "@reintersect/database";
import { randomBytes } from "node:crypto";
import { createId } from "@paralleldrive/cuid2";
import { PrismaPg } from "@prisma/adapter-pg";
import { type MemoryScope, pairMemoryScope, scopeKey } from "@reintersect/agent-memory/schema";
import { PrismaClient } from "@reintersect/database";
import { Match } from "effect";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

export type AgentMemoryProvenanceSeed =
  | { conversationId: string; userMessageId?: string }
  | { postId: string };

interface MemberScopeSeed {
  organizationId: string;
  scopeKind: "member";
  memberId: string;
}

interface CircleScopeSeed {
  organizationId: string;
  scopeKind: "circle";
  teamId: string;
}

interface WorkspaceScopeSeed {
  organizationId: string;
  scopeKind: "workspace";
}

interface PairScopeSeed {
  organizationId: string;
  scopeKind: "pair";
  memberIds: readonly [string, string];
}

export type AgentMemoryScopeSeed =
  | MemberScopeSeed
  | CircleScopeSeed
  | WorkspaceScopeSeed
  | PairScopeSeed;

export type AgentMemorySeed = AgentMemoryScopeSeed & {
  kind: AgentMemoryKind;
  text: string;
  provenance?: AgentMemoryProvenanceSeed;
};

export type AgentMemoryProfileSeed = AgentMemoryScopeSeed & {
  summary: string;
};

const scopeOf = Match.type<AgentMemoryScopeSeed>().pipe(
  Match.discriminatorsExhaustive("scopeKind")({
    member: ({ organizationId, memberId }): MemoryScope => ({
      kind: "member",
      organizationId,
      memberId,
    }),
    circle: ({ organizationId, teamId }): MemoryScope => ({
      kind: "circle",
      organizationId,
      teamId,
    }),
    workspace: ({ organizationId }): MemoryScope => ({ kind: "workspace", organizationId }),
    pair: ({ organizationId, memberIds }): MemoryScope =>
      pairMemoryScope({ organizationId, memberIds }),
  }),
);

const scopeColumns = (scope: MemoryScope) => ({
  organizationId: scope.organizationId,
  scopeKind: scope.kind,
  scopeKey: scopeKey(scope),
  memberId: scope.kind === "member" ? scope.memberId : null,
  teamId: scope.kind === "circle" ? scope.teamId : null,
});

const pairColumns = (scope: MemoryScope) => ({
  pairMemberAId: scope.kind === "pair" ? scope.memberAId : null,
  pairMemberBId: scope.kind === "pair" ? scope.memberBId : null,
});

export const seedAgentMemory = async (seed: AgentMemorySeed) => {
  const scope = scopeOf(seed);
  const memory = await prisma.agentMemory.create({
    data: {
      id: createId(),
      ...scopeColumns(scope),
      ...pairColumns(scope),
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
  const columns = scopeColumns(scopeOf(seed));
  const summarizedAt = new Date();

  await prisma.agentMemoryScopeProfile.deleteMany({
    where: { organizationId: columns.organizationId, scopeKey: columns.scopeKey },
  });

  const profile = await prisma.agentMemoryScopeProfile.create({
    data: {
      id: createId(),
      ...columns,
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
