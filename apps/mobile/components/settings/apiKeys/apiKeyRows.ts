import type { ApiKeyAccess } from "@reintersect/effect/schema";
import type {
  ApiKeyCounts,
  ApiKeyFilters,
  ApiKeyRowData,
  ApiKeySource,
  ApiKeyStatusFilter,
  ApiKeyZeroSource,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { apiKeyLifecycle, getApiKeyMetadata } from "@reintersect/effect/schema";
import { Array, Option, pipe } from "effect";
import { calendarDate } from "@/lib/calendarTime";

export const API_KEY_MASK = "••••";

export const DEFAULT_API_KEY_FILTERS: ApiKeyFilters = { status: "active", access: null, term: "" };

const STATUS_ORDER = [
  "active",
  "expired",
  "revoked",
  "all",
] as const satisfies ReadonlyArray<ApiKeyStatusFilter>;

const STATUS_LABELS = {
  all: () => m.common_labels_all(),
  active: () => m.settings_user_api_keys_filter_active(),
  expired: () => m.common_status_expired(),
  revoked: () => m.common_status_revoked(),
} satisfies Record<ApiKeyStatusFilter, () => string>;

const ACCESS_LABELS = {
  any: () => m.settings_user_api_keys_filter_any_access(),
  read: () => m.common_labels_read_only(),
  readWrite: () => m.common_labels_read_and_write(),
} satisfies Record<ApiKeyAccess | "any", () => string>;

const timestampOf = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value) ? null : value;

export const accessLabel = (access: ApiKeyAccess) => ACCESS_LABELS[access]();

export const scopeApiKeysToMember = (sources: ReadonlyArray<ApiKeyZeroSource>, memberId: string) =>
  Array.filterMap(sources, (source) =>
    pipe(
      Option.fromNullable(getApiKeyMetadata(source.metadata)),
      Option.filter(
        (metadata) => metadata.memberId === memberId && timestampOf(source.deletedAt) === null,
      ),
      Option.map((metadata) => ({
        access: metadata.access,
        enabled: source.enabled,
        expiresAt: source.expiresAt,
        id: source.id,
        lastRequest: source.lastRequest,
        name: source.name,
        prefix: source.prefix,
        start: source.start,
      })),
    ),
  );

export const deriveApiKeyRow = (source: ApiKeySource, now: number): ApiKeyRowData => {
  const lastUsedAt = timestampOf(source.lastRequest);
  const expiresAt = timestampOf(source.expiresAt);
  const status = apiKeyLifecycle({ enabled: source.enabled, expiresAtMillis: expiresAt }, now);

  return {
    kind: "key",
    key: source.id,
    id: source.id,
    access: source.access,
    expires:
      status === "active" && expiresAt !== null
        ? m.settings_user_api_keys_expires_on({ date: calendarDate(expiresAt) })
        : undefined,
    lastUsed:
      lastUsedAt === null
        ? m.settings_user_api_keys_never_used()
        : m.settings_user_api_keys_last_used_on({ date: calendarDate(lastUsedAt) }),
    maskedKey: `${source.start || source.prefix || ""}${API_KEY_MASK}`,
    name: source.name?.trim() || m.settings_user_api_keys_unnamed_key(),
    status,
  };
};

export const nextApiKeyExpiryAt = (sources: ReadonlyArray<ApiKeySource>, now: number) =>
  pipe(
    sources,
    Array.filterMap((source) =>
      pipe(
        Option.fromNullable(timestampOf(source.expiresAt)),
        Option.filter((expiresAt) => source.enabled !== false && expiresAt > now),
      ),
    ),
    Array.match({ onEmpty: () => null, onNonEmpty: (deadlines) => Math.min(...deadlines) }),
  );

export const filterApiKeyRows = (
  rows: ReadonlyArray<ApiKeyRowData>,
  { status, access, term }: ApiKeyFilters,
) => {
  const needle = term.trim().toLocaleLowerCase();

  return Array.filter(
    rows,
    (row) =>
      (status === "all" || row.status === status) &&
      (access === null || row.access === access) &&
      (needle.length === 0 || row.name.toLocaleLowerCase().includes(needle)),
  );
};

export const countApiKeyRows = (rows: ReadonlyArray<ApiKeyRowData>) => ({
  all: rows.length,
  active: Array.filter(rows, (row) => row.status === "active").length,
  expired: Array.filter(rows, (row) => row.status === "expired").length,
  revoked: Array.filter(rows, (row) => row.status === "revoked").length,
  read: Array.filter(rows, (row) => row.access === "read").length,
  readWrite: Array.filter(rows, (row) => row.access === "readWrite").length,
});

export const isNarrowed = ({ status, access }: ApiKeyFilters) =>
  status !== "active" || access !== null;

export const apiKeyFilterLabel = ({ status, access }: ApiKeyFilters) =>
  access === null
    ? STATUS_LABELS[status]()
    : m.settings_user_api_keys_filter_trigger({
        status: STATUS_LABELS[status](),
        access: ACCESS_LABELS[access](),
      });

const countOf = (count: number) => (count > 0 ? String(count) : undefined);

interface ApiKeyFilterItemsOptions {
  readonly filters: ApiKeyFilters;
  readonly counts: ApiKeyCounts;
  readonly onChange: (filters: ApiKeyFilters) => void;
}

export const apiKeyFilterItems = ({ filters, counts, onChange }: ApiKeyFilterItemsOptions) => [
  {
    inline: true,
    label: m.settings_user_api_keys_filter_status(),
    submenu: Array.map(STATUS_ORDER, (status) => ({
      label: STATUS_LABELS[status](),
      subtitle: countOf(counts[status]),
      checked: filters.status === status,
      onPress: () => onChange({ ...filters, status }),
    })),
  },
  {
    inline: true,
    label: m.common_labels_access(),
    submenu: Array.map([null, "read", "readWrite"] as const, (access) => ({
      label: ACCESS_LABELS[access ?? "any"](),
      subtitle: countOf(access === null ? counts.all : counts[access]),
      checked: filters.access === access,
      onPress: () => onChange({ ...filters, access }),
    })),
  },
];
