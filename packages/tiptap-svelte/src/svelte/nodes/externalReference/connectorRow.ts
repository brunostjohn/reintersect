import type {
  ConnectorResourceProviderValue,
  ConnectorResourceRecord,
} from "@reintersect/effect/schema";

export interface ConnectorResourceRow {
  readonly provider: ConnectorResourceProviderValue;
  readonly externalRef: string;
  readonly url: string;
  readonly title: string;
  readonly description: string;
  readonly state: string | null;
  readonly authorLogin: string | null;
  readonly authorName: string | null;
  readonly authorAvatarUrl: string | null;
  readonly externalCreatedAt: number | null;
  readonly externalUpdatedAt: number | null;
  readonly details: unknown;
  readonly syncedAt: number | null;
  readonly goneAt: number | null;
}

const dateOf = (value: number | null) => (value === null ? null : new Date(value));

export const connectorRecordOfRow = (row: ConnectorResourceRow): ConnectorResourceRecord => ({
  provider: row.provider,
  externalRef: row.externalRef,
  url: row.url,
  title: row.title,
  description: row.description,
  state: row.state,
  authorLogin: row.authorLogin,
  authorName: row.authorName,
  authorAvatarUrl: row.authorAvatarUrl,
  externalCreatedAt: dateOf(row.externalCreatedAt),
  externalUpdatedAt: dateOf(row.externalUpdatedAt),
  details: row.details,
  syncedAt: dateOf(row.syncedAt),
});
