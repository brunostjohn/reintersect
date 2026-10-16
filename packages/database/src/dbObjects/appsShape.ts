import type { DbObjectGroup } from "./types.ts";

export const APPS_SHAPE: DbObjectGroup = {
  id: "apps_shape",
  functions: [],
  triggers: [],
  checks: [
    {
      name: "AppInstall_kind_check",
      table: "AppInstall",
      expression: `
    ("kind" = 'Workspace' AND "memberId" IS NULL)
    OR ("kind" = 'DevMember' AND "memberId" IS NOT NULL)
`,
    },
    {
      name: "IntegrationBlock_host_check",
      table: "IntegrationBlock",
      expression: `
    ("commentId" IS NULL OR "teamId" IS NOT NULL)
    AND ("postId" IS NULL OR "teamId" IS NOT NULL)
    AND ("messageId" IS NULL OR ("postId" IS NULL AND "teamId" IS NULL))
    AND ("invocationId" IS NULL OR ("postId" IS NULL AND "commentId" IS NULL AND "messageId" IS NULL))
`,
    },
  ],
  partialIndexes: [
    {
      name: "AppInstall_live_workspace_key",
      table: "AppInstall",
      columns: ["appId", "organizationId"],
      unique: true,
      where: `"kind" = 'Workspace' AND "status" <> 'Revoked'`,
    },
    {
      name: "AppInstall_live_dev_member_key",
      table: "AppInstall",
      columns: ["appId", "memberId"],
      unique: true,
      where: `"kind" = 'DevMember' AND "status" <> 'Revoked'`,
    },
    {
      name: "AppVersion_published_key",
      table: "AppVersion",
      columns: ["appId"],
      unique: true,
      where: `"status" = 'Published'`,
    },
    {
      name: "AppEventSubscription_workspace_key",
      table: "AppEventSubscription",
      columns: ["installId", "type"],
      unique: true,
      where: `"teamId" IS NULL`,
    },
    {
      name: "AppDelivery_pending_due_idx",
      table: "AppDelivery",
      columns: ["nextAttemptAt"],
      unique: false,
      where: `"status" = 'Pending'`,
    },
  ],
};
