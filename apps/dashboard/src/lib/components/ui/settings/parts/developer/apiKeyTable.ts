import type {
  ApiKeyFilters,
  ApiKeyStatus,
  ApiKeyStatusFilter,
  ApiKeyTableRow,
  ApiKeyTableSource,
  ApiKeyZeroSource,
} from "$lib/components/ui/settings/parts/developer/types";
import { m } from "@reintersect/copy/messages";
import { apiKeyLifecycle, getApiKeyMetadata } from "@reintersect/effect/schema";
import { Array, Option, Order, pipe } from "effect";

export const API_KEY_MASK = "••••";

export const API_KEY_STATUS_FILTERS = ["all", "active", "expired", "revoked"] as const;

export const API_KEY_ACCESS_FILTERS = ["read", "readWrite"] as const;

const STATUS_BY_FILTER = {
  active: "Active",
  expired: "Expired",
  revoked: "Revoked",
} as const satisfies Record<Exclude<ApiKeyStatusFilter, "all">, ApiKeyStatus>;

const API_KEY_DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  timeZone: "UTC",
  year: "numeric",
});

const toEpochMillis = (value: Date | number | string | null | undefined) => {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;

  const epochMillis = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(epochMillis) ? epochMillis : null;
};

export const maskApiKey = ({ prefix, start }: Pick<ApiKeyTableSource, "prefix" | "start">) => {
  const visiblePart = start || prefix || "";
  return `${visiblePart}${API_KEY_MASK}`;
};

export const formatApiKeyDate = (value: Date | number | string | null | undefined) => {
  const epochMillis = toEpochMillis(value);
  return epochMillis === null
    ? m.settings_user_api_keys_never()
    : API_KEY_DATE_FORMATTER.format(epochMillis);
};

export const getApiKeyStatus = (
  { enabled, expiresAt }: Pick<ApiKeyTableSource, "enabled" | "expiresAt">,
  now: number,
): ApiKeyStatus =>
  STATUS_BY_FILTER[apiKeyLifecycle({ enabled, expiresAtMillis: toEpochMillis(expiresAt) }, now)];

export const getNextApiKeyExpiryAt = <Row extends Pick<ApiKeyTableSource, "enabled" | "expiresAt">>(
  sources: readonly Row[],
  now: number,
) =>
  pipe(
    sources,
    Array.filterMap((source) => {
      if (source.enabled === false) return Option.none();
      const expiresAt = toEpochMillis(source.expiresAt);
      return expiresAt !== null && expiresAt > now ? Option.some(expiresAt) : Option.none();
    }),
    Array.sort(Order.number),
    Array.head,
    Option.getOrNull,
  );

export const scopeApiKeysToMember = <Row extends ApiKeyZeroSource>(
  sources: readonly Row[],
  memberId: string,
) =>
  pipe(
    sources,
    Array.filterMap((source) =>
      pipe(
        getApiKeyMetadata(source.metadata),
        Option.fromNullable,
        Option.filter(
          (metadata) => metadata.memberId === memberId && toEpochMillis(source.deletedAt) === null,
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
    ),
  );

export const deriveApiKeyTableRow = (source: ApiKeyTableSource, now: number) => {
  const lastUsedAt = toEpochMillis(source.lastRequest);
  const expiresAt = toEpochMillis(source.expiresAt);
  const status = getApiKeyStatus(source, now);

  return {
    access: source.access,
    expires:
      status === "Active" && expiresAt !== null
        ? m.settings_user_api_keys_expires_on({ date: API_KEY_DATE_FORMATTER.format(expiresAt) })
        : undefined,
    id: source.id,
    lastUsed:
      lastUsedAt === null
        ? m.settings_user_api_keys_never_used()
        : m.settings_user_api_keys_last_used_on({
            date: API_KEY_DATE_FORMATTER.format(lastUsedAt),
          }),
    lastUsedAt,
    maskedKey: maskApiKey(source),
    name: source.name?.trim() || m.settings_user_api_keys_unnamed_key(),
    status,
  } satisfies ApiKeyTableRow;
};

export const deriveApiKeyTableRows = (sources: readonly ApiKeyTableSource[], now: number) =>
  pipe(
    sources,
    Array.map((source) => deriveApiKeyTableRow(source, now)),
  );

export const filterApiKeyRows = (
  rows: ReadonlyArray<ApiKeyTableRow>,
  { status, access, term }: ApiKeyFilters,
) => {
  const needle = term.trim().toLocaleLowerCase();

  return Array.filter(
    rows,
    (row) =>
      (status === "all" || row.status === STATUS_BY_FILTER[status]) &&
      (access === null || row.access === access) &&
      (needle.length === 0 || row.name.toLocaleLowerCase().includes(needle)),
  );
};

export const countApiKeyRows = (rows: ReadonlyArray<ApiKeyTableRow>) => {
  const withStatus = (status: ApiKeyStatus) => Array.filter(rows, (row) => row.status === status);

  return {
    all: rows.length,
    active: withStatus("Active").length,
    expired: withStatus("Expired").length,
    revoked: withStatus("Revoked").length,
    read: Array.filter(rows, (row) => row.access === "read").length,
    readWrite: Array.filter(rows, (row) => row.access === "readWrite").length,
  };
};
