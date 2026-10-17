import type { ApiKeyAccess, ApiKeyLifecycle } from "@reintersect/effect/schema";

export type ApiKeyStatusFilter = "all" | ApiKeyLifecycle;

export type ApiKeyAction = "revoke" | "delete";

export type ApiKeyTimestamp = number | null | undefined;

export interface ApiKeyZeroSource {
  readonly deletedAt?: ApiKeyTimestamp;
  readonly enabled?: boolean | null;
  readonly expiresAt?: ApiKeyTimestamp;
  readonly id: string;
  readonly lastRequest?: ApiKeyTimestamp;
  readonly metadata?: string | null;
  readonly name?: string | null;
  readonly prefix?: string | null;
  readonly start?: string | null;
}

export interface ApiKeySource {
  readonly access: ApiKeyAccess;
  readonly enabled?: boolean | null;
  readonly expiresAt?: ApiKeyTimestamp;
  readonly id: string;
  readonly lastRequest?: ApiKeyTimestamp;
  readonly name?: string | null;
  readonly prefix?: string | null;
  readonly start?: string | null;
}

export interface ApiKeyRowData {
  readonly kind: "key";
  readonly key: string;
  readonly id: string;
  readonly access: ApiKeyAccess;
  readonly expires: string | undefined;
  readonly lastUsed: string;
  readonly maskedKey: string;
  readonly name: string;
  readonly status: ApiKeyLifecycle;
}

export interface ApiKeyFilters {
  readonly status: ApiKeyStatusFilter;
  readonly access: ApiKeyAccess | null;
  readonly term: string;
}

export interface ApiKeyCounts {
  readonly all: number;
  readonly active: number;
  readonly expired: number;
  readonly revoked: number;
  readonly read: number;
  readonly readWrite: number;
}
