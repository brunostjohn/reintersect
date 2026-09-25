import type {
  ApiKeyStatus,
  ApiKeyTableSource,
  ApiKeyZeroSource,
} from "$lib/components/ui/settings/parts/developer/types";
import { m } from "@reintersect/copy/messages";
import { getApiKeyMetadata } from "@reintersect/effect/schema";
import { Array, Option, Order, pipe } from "effect";

export const API_KEY_MASK = "••••••••••••";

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
): ApiKeyStatus => {
  if (enabled === false) return "Revoked";

  const expiresAtMillis = toEpochMillis(expiresAt);
  if (expiresAtMillis !== null && expiresAtMillis <= now) return "Expired";

  return "Active";
};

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
        Option.filter((metadata) => metadata.memberId === memberId),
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

  return {
    access: source.access,
    id: source.id,
    lastUsed:
      lastUsedAt === null
        ? m.settings_user_api_keys_never()
        : API_KEY_DATE_FORMATTER.format(lastUsedAt),
    lastUsedAt,
    maskedKey: maskApiKey(source),
    name: source.name?.trim() || m.settings_user_api_keys_unnamed_key(),
    status: getApiKeyStatus(source, now),
  };
};

export const deriveApiKeyTableRows = (sources: readonly ApiKeyTableSource[], now: number) =>
  pipe(
    sources,
    Array.map((source) => deriveApiKeyTableRow(source, now)),
  );
