import type { DbObjectGroup } from "./types.ts";

export const CALL_SCOPE: DbObjectGroup = {
  id: "call_scope",
  functions: [],
  triggers: [],
  checks: [
    {
      name: "Call_scope_check",
      table: "Call",
      expression: `
    ("teamId" IS NOT NULL AND "postId" IS NOT NULL AND "dmMemberAId" IS NULL AND "dmMemberBId" IS NULL AND "ringOutcome" IS NULL)
    OR ("teamId" IS NULL AND "postId" IS NULL AND "dmMemberAId" IS NOT NULL AND "dmMemberBId" IS NOT NULL AND "dmMemberAId" COLLATE "C" < "dmMemberBId" COLLATE "C")
`,
    },
  ],
  partialIndexes: [],
};
