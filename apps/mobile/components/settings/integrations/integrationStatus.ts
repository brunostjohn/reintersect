import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import { m } from "@reintersect/copy/messages";
import { integrationProviderLabel } from "@reintersect/effect/schema";

export type WorkspaceIntegrationRow = QueryResultType<
  typeof queries.integrations.workspaceIntegrations
>[number];

const CONNECTION_DATE = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const sinceClause = (epochMillis: number) =>
  m.settings_workspace_integrations_date_since({ date: CONNECTION_DATE.format(epochMillis) });

const onClause = (epochMillis: number) =>
  m.settings_workspace_integrations_date_on({ date: CONNECTION_DATE.format(epochMillis) });

const accountClause = ({ accountLabel, provider }: WorkspaceIntegrationRow) =>
  accountLabel == null || accountLabel === integrationProviderLabel(provider)
    ? ""
    : m.settings_workspace_integrations_account_clause({ accountLabel });

export const integrationDirectoryDetail = (row: WorkspaceIntegrationRow) => {
  if (row.status === "Suspended") return m.settings_workspace_integrations_status_suspended();
  if (row.status === "Revoked") return m.common_status_revoked();
  if (row.refreshFailedAt != null) {
    return m.settings_workspace_integrations_lost_access({
      dateClause: onClause(row.refreshFailedAt),
    });
  }
  return `${m.common_status_connected()}${accountClause(row)}${sinceClause(row.createdAt)}`;
};
