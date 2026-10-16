import type { DbObjectGroup } from "./types.ts";

export const ACTOR_SHAPE: DbObjectGroup = {
  id: "actor_shape",
  functions: [],
  triggers: [],
  checks: [
    {
      name: "Actor_shape_check",
      table: "Actor",
      expression: `
    ("kind" = 'member' AND "memberId" = "id" AND "appStreamId" IS NULL AND "appInstallId" IS NULL AND "personaKey" IS NULL)
    OR ("kind" = 'app' AND "memberId" IS NULL AND "appStreamId" IS NOT NULL AND "appInstallId" IS NULL AND "personaKey" IS NOT NULL)
    OR ("kind" = 'app' AND "memberId" IS NULL AND "appStreamId" IS NULL AND "appInstallId" IS NOT NULL AND "personaKey" IS NULL)
    OR ("kind" = 'imported' AND "memberId" IS NULL AND "appStreamId" IS NULL AND "appInstallId" IS NULL AND "personaKey" IS NULL AND "displayName" IS NOT NULL)
    OR ("kind" = 'agent' AND "memberId" IS NULL AND "appStreamId" IS NULL AND "appInstallId" IS NULL AND "personaKey" IS NULL)
    OR ("kind" = 'external' AND "memberId" IS NULL AND "appStreamId" IS NULL AND "appInstallId" IS NULL AND "personaKey" IS NULL AND "sourcePeerId" IS NOT NULL AND "externalUserId" IS NOT NULL AND "displayName" IS NOT NULL)
`,
    },
  ],
  partialIndexes: [],
};
