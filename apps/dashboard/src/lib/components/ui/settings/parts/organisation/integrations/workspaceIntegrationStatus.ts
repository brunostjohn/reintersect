import type { WorkspaceIntegrationQueryRow } from "./types";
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

const dateClause = (epochMillis: number, word: "on" | "since") => {
  const formatted = formatConnectionDate(new Date(epochMillis).toISOString());

  return formatted === null ? "" : ` ${word} ${formatted}`;
};

const lostAccessLine = (epochMillis: number) =>
  `Reintersect lost access${dateClause(epochMillis, "on")}`;

const accountClause = ({ accountLabel, provider }: IntegrationStatusRow) =>
  accountLabel === null || accountLabel === integrationProviderLabel(provider)
    ? ""
    : ` as ${accountLabel}`;

const circleCountClause = (count: number) => {
  if (count === 0) return "";
  if (count === 1) return ", used by 1 circle";

  return `, used by ${count} circles`;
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
  if (row.status === "Suspended") return "Suspended";
  if (row.status === "Revoked") return "Revoked";
  if (row.refreshFailedAt !== null) return lostAccessLine(row.refreshFailedAt);

  const connected = `Connected${accountClause(row)}${dateClause(row.createdAt, "since")}`;

  return `${connected}${circleCountClause(circleCount)}`;
};

export const integrationHeaderFacts = ({ description, row }: IntegrationFactsOptions) => {
  if (row === null) return description;
  if (row.status === "Suspended") return `Suspended${dateClause(row.updatedAt, "on")}`;
  if (row.status === "Revoked") return "Revoked";
  if (row.refreshFailedAt !== null) return lostAccessLine(row.refreshFailedAt);

  const installedBy = row.installedByMember?.user?.name ?? null;
  const by = installedBy === null ? "" : ` by ${installedBy}`;

  return `Connected${accountClause(row)}${by}${dateClause(row.createdAt, "since")}${granolaClause(row.metadata)}`;
};

const granolaClause = (metadata: unknown) =>
  Schema.decodeUnknownOption(WorkspaceIntegrationMetadataSchema)(metadata).pipe(
    Option.flatMapNullable(({ granola }) => granola),
    Option.match({
      onNone: () => "",
      onSome: ({ webhookRegistered }) =>
        webhookRegistered ? ", instant sync on" : ", checking every 10 minutes",
    }),
  );

export const linearEmojiProvisioned = (metadata: unknown) =>
  Schema.decodeUnknownOption(WorkspaceIntegrationMetadataSchema)(metadata).pipe(
    Option.flatMapNullable(({ linear }) => linear),
    Option.exists(({ emojiId }) => emojiId !== null),
  );
