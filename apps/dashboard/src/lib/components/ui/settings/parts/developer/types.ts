import type { ApiKeyAccess } from "@reintersect/effect/schema";

export type ApiKeyExpiry = "Never" | "30" | "90" | "365";

export type ApiKeyStatus = "Active" | "Expired" | "Revoked";

export type ApiKeyStatusFilter = "all" | "active" | "expired" | "revoked";

export type ApiKeyAction = "revoke" | "delete";

export interface ApiKeyZeroSource {
  readonly deletedAt?: Date | number | string | null;
  readonly enabled?: boolean | null;
  readonly expiresAt?: Date | number | string | null;
  readonly id: string;
  readonly lastRequest?: Date | number | string | null;
  readonly metadata?: string | null;
  readonly name?: string | null;
  readonly prefix?: string | null;
  readonly start?: string | null;
}

export interface ApiKeyTableSource {
  readonly access: ApiKeyAccess;
  readonly enabled?: boolean | null;
  readonly expiresAt?: Date | number | string | null;
  readonly id: string;
  readonly lastRequest?: Date | number | string | null;
  readonly name?: string | null;
  readonly prefix?: string | null;
  readonly start?: string | null;
}

export interface ApiKeyTableRow {
  readonly access: ApiKeyAccess;
  readonly expires: string | undefined;
  readonly id: string;
  readonly lastUsed: string;
  readonly lastUsedAt: number | null;
  readonly maskedKey: string;
  readonly name: string;
  readonly status: ApiKeyStatus;
}

export interface ApiKeyFilters {
  readonly status: ApiKeyStatusFilter;
  readonly access: ApiKeyAccess | null;
  readonly term: string;
}

export interface CreateApiKeyFormProps {
  readonly onCancel: () => void;
  readonly onCreated: (key: string) => void | Promise<void>;
}
