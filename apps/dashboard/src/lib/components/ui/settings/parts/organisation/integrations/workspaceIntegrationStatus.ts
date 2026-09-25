import type { WorkspaceIntegrationQueryRow } from "./types";
import { m } from "@reintersect/copy/messages";
import {
  integrationProviderLabel,
  WorkspaceIntegrationMetadataSchema,
} from "@reintersect/effect/schema";
import { Option, Schema } from "effect";
import { formatConnectionDate } from "$lib/components/connections/formatConnectionDate";

export type IntegrationTone = "live" | "neutral" | "failed";

export interface IntegrationStatusRow {
  readonly provider: WorkspaceIntegrationQueryRow["provider"];
  readonly status: WorkspaceIntegrationQueryRow["status"];
  readonly accountLabel: string | null;
  readonly refreshFailedAt: number | null;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly installedByMember?: { readonly user?: { readonly name: string } | null } | null;
  readonly metadata?: unknown;
}

interface IntegrationDetailOptions {
  readonly description: string;
  readonly row: IntegrationStatusRow | null;
  readonly circleCount: number;
}

interface IntegrationFactsOptions {
  readonly description: string;
  readonly row: IntegrationStatusRow | null;
}

const DATE_CLAUSES = {
  on: (date: string) => m.settings_workspace_integrations_date_on({ date }),
  since: (date: string) => m.settings_workspace_integrations_date_since({ date }),
} satisfies Record<"on" | "since", (date: string) => string>;

const dateClause = (epochMillis: number, word: keyof typeof DATE_CLAUSES) => {
  const formatted = formatConnectionDate(new Date(epochMillis).toISOString());

  return formatted === null ? "" : DATE_CLAUSES[word](formatted);
};

const lostAccessLine = (epochMillis: number) =>
  m.settings_workspace_integrations_lost_access({ dateClause: dateClause(epochMillis, "on") });

const accountClause = ({ accountLabel, provider }: IntegrationStatusRow) =>
  accountLabel === null || accountLabel === integrationProviderLabel(provider)
    ? ""
    : m.settings_workspace_integrations_account_clause({ accountLabel });

const circleCountClause = (count: number) => {
  if (count === 0) return "";

  return m.settings_workspace_integrations_used_by_circles({ count });
};

export const isIntegrationLive = (row: IntegrationStatusRow | null) =>
  row !== null && row.status === "Active" && row.refreshFailedAt === null;

export const integrationTone = (row: IntegrationStatusRow | null): IntegrationTone => {
  if (row === null) return "neutral";
  if (row.status === "Suspended" || row.status === "Revoked") return "neutral";
  if (row.refreshFailedAt !== null) return "failed";

  return "live";
};

export const integrationDirectoryDetail = ({
  description,
  row,
  circleCount,
}: IntegrationDetailOptions) => {
  if (row === null) return description;
  if (row.status === "Suspended") return m.settings_workspace_integrations_status_suspended();
  if (row.status === "Revoked") return m.common_status_revoked();
  if (row.refreshFailedAt !== null) return lostAccessLine(row.refreshFailedAt);

  const connected = `${m.common_status_connected()}${accountClause(row)}${dateClause(row.createdAt, "since")}`;

  return `${connected}${circleCountClause(circleCount)}`;
};

export const integrationHeaderFacts = ({ description, row }: IntegrationFactsOptions) => {
  if (row === null) return description;
  if (row.status === "Suspended") {
    return `${m.settings_workspace_integrations_status_suspended()}${dateClause(row.updatedAt, "on")}`;
  }
  if (row.status === "Revoked") return m.common_status_revoked();
  if (row.refreshFailedAt !== null) return lostAccessLine(row.refreshFailedAt);

  const installedBy = row.installedByMember?.user?.name ?? null;
  const by =
    installedBy === null
      ? ""
      : m.settings_workspace_integrations_installed_by_clause({ installedBy });

  return `${m.common_status_connected()}${accountClause(row)}${by}${dateClause(row.createdAt, "since")}${granolaClause(row.metadata)}`;
};

const granolaClause = (metadata: unknown) =>
  Schema.decodeUnknownOption(WorkspaceIntegrationMetadataSchema)(metadata).pipe(
    Option.flatMapNullable(({ granola }) => granola),
    Option.match({
      onNone: () => "",
      onSome: ({ webhookRegistered }) =>
        webhookRegistered
          ? m.settings_workspace_integrations_granola_instant_sync_clause()
          : m.settings_workspace_integrations_granola_polling_clause(),
    }),
  );

export const linearEmojiProvisioned = (metadata: unknown) =>
  Schema.decodeUnknownOption(WorkspaceIntegrationMetadataSchema)(metadata).pipe(
    Option.flatMapNullable(({ linear }) => linear),
    Option.exists(({ emojiId }) => emojiId !== null),
  );
