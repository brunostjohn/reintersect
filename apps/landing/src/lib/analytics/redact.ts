import type { BeforeSendFn, Properties } from "posthog-js";

const INVITE_CODE_PARAMS: readonly string[] = ["code", "ref"];

export const carriesInviteCode = (search: string) => {
  const params = new URLSearchParams(search);

  return INVITE_CODE_PARAMS.some((key) => params.has(key));
};

const QUERY = /\?[^#\s"'<>]*/g;

const MAX_DEPTH = 8;

const SNAPSHOT_DATA_PROPERTY = "$snapshot_data";

const stripInviteParams = (query: string) => {
  const params = Array.from(new URLSearchParams(query));
  const kept = params.filter(([key]) => !INVITE_CODE_PARAMS.includes(key));
  if (kept.length === params.length) return query;

  const rest = new URLSearchParams(kept).toString();
  return rest === "" ? "" : `?${rest}`;
};

const isPlainRecord = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== "object") return false;

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

const redactAtDepth = (value: unknown, depth: number): unknown => {
  if (typeof value === "string") return value.replace(QUERY, stripInviteParams);
  if (depth === MAX_DEPTH) return value;
  if (Array.isArray(value)) return value.map((item) => redactAtDepth(item, depth + 1));
  if (isPlainRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, redactAtDepth(item, depth + 1)]),
    );
  }

  return value;
};

const redactProperties = (properties: Properties) =>
  Object.fromEntries(
    Object.entries(properties).map(([key, value]) => [
      key,
      key === SNAPSHOT_DATA_PROPERTY ? value : redactAtDepth(value, 0),
    ]),
  );

const redactOptionalProperties = (properties: Properties | undefined) =>
  properties === undefined ? undefined : redactProperties(properties);

export const redactInviteCodes: BeforeSendFn = (result) => {
  if (result === null) return null;

  return {
    ...result,
    properties: redactProperties(result.properties),
    $set: redactOptionalProperties(result.$set),
    $set_once: redactOptionalProperties(result.$set_once),
  };
};
