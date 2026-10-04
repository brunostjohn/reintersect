import type { DbObjectGroup } from "./types.ts";

export const AGENT_MEMORY_INDEXES: DbObjectGroup = {
  id: "agent_memory_indexes",
  functions: [],
  triggers: [],
  checks: [],
  partialIndexes: [
    {
      name: "AgentMemory_current_scope_content_key",
      table: "AgentMemory",
      columns: ["organizationId", "scopeKey", "contentHash"],
      unique: true,
      where: `"supersededAt" IS NULL AND "forgottenAt" IS NULL`,
    },
  ],
};
