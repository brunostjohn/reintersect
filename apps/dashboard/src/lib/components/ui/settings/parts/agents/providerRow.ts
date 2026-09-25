import type { ModelProvider } from "@reintersect/database";
import { Match } from "effect";

export const providerDisplayName = (provider: ModelProvider) =>
  Match.value(provider).pipe(
    Match.when("AnthropicClaudeCode", () => "Claude Code"), // i18n-ignore: product name
    Match.when("OpenAICodex", () => "OpenAI Codex"), // i18n-ignore: product name
    Match.exhaustive,
  );

export interface ConnectedProviderRecord {
  readonly provider: ModelProvider;
  readonly accountEmail?: string | null;
  readonly refreshFailedAt?: number | Date | null;
  readonly createdAt?: number | Date | null;
}

export interface ProviderRow {
  readonly provider: ModelProvider;
  readonly accountEmail: string | null;
  readonly connectedAt: Date | null;
  readonly needsReconnect: boolean;
}

const toDate = (value: number | Date | null | undefined) => {
  if (value instanceof Date) return value;
  if (typeof value === "number") return new Date(value);

  return null;
};

const nonEmpty = (value: string | null | undefined) => {
  const trimmed = value?.trim();

  return trimmed && trimmed.length > 0 ? trimmed : null;
};

export const needsReconnect = (record: ConnectedProviderRecord) =>
  toDate(record.refreshFailedAt) !== null;

export const toProviderRow = (record: ConnectedProviderRecord): ProviderRow => ({
  provider: record.provider,
  accountEmail: nonEmpty(record.accountEmail),
  connectedAt: toDate(record.createdAt),
  needsReconnect: needsReconnect(record),
});
