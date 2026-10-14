import type { DbObjectGroup } from "./types.ts";

export const AGENT_MEMORY_PAIR_SCOPE: DbObjectGroup = {
  id: "agent_memory_pair_scope",
  functions: [],
  triggers: [],
  checks: [
    {
      name: "AgentMemory_pair_scope_check",
      table: "AgentMemory",
      expression: `
    ("scopeKind" <> 'pair' AND "pairMemberAId" IS NULL AND "pairMemberBId" IS NULL)
    OR ("scopeKind" = 'pair' AND "pairMemberAId" IS NOT NULL AND "pairMemberBId" IS NOT NULL AND "pairMemberAId" COLLATE "C" < "pairMemberBId" COLLATE "C" AND "memberId" IS NULL AND "teamId" IS NULL AND "repositoryId" IS NULL)
`,
    },
  ],
  partialIndexes: [],
};
