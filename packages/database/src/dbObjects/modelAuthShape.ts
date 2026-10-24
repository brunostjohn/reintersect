import type { DbObjectGroup } from "./types.ts";

export const MODEL_AUTH_SHAPE: DbObjectGroup = {
  id: "model_auth_shape",
  functions: [],
  triggers: [],
  checks: [
    {
      name: "ThirdPartyModelAuth_owner_check",
      table: "ThirdPartyModelAuth",
      expression: `
    num_nonnulls("userId", "organizationId") = 1
`,
    },
    {
      name: "WorkspaceModelShare_reservePercent_check",
      table: "WorkspaceModelShare",
      expression: `
    "reservePercent" IN (25, 50, 75)
`,
    },
  ],
  partialIndexes: [],
};
