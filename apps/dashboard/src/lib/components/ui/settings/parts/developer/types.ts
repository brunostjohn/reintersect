import type { ApiKeyAccess } from "@reintersect/effect/schema";

export type ApiKeyExpiry = "Never" | "30" | "90" | "365";

export type ApiKeyStatus = "Active" | "Expired" | "Revoked";

export interface ApiKeyZeroSource {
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
  readonly id: string;
  readonly lastUsed: string;
  readonly lastUsedAt: number | null;
  readonly maskedKey: string;
  readonly name: string;
  readonly status: ApiKeyStatus;
}

export interface CreateApiKeyFormProps {
  readonly onCancel: () => void;
  readonly onCreated: (key: string) => void | Promise<void>;
}

export interface ApiKeysTableProps {
  readonly apiKeys: readonly ApiKeyTableSource[];
  readonly error?: unknown;
  readonly loading?: boolean;
  readonly refreshing?: boolean;
  readonly onRetry?: () => void;
  readonly onRevoke?: (keyId: string) => void | Promise<void>;
}

export interface ApiKeyFilterOptions {
  readonly columnId: "access" | "status";
  readonly value: ApiKeyAccess | ApiKeyStatus;
  readonly checked: boolean;
}
