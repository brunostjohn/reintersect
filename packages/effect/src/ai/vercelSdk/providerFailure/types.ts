import { APICallError } from "ai";
import { Array, Option, pipe, Record } from "effect";
import { providerErrorText } from "#services/aiObservability/redactedError";

export const UNIFIED_RESET_CAP_MILLIS = 21_600_000;

const MIN_EXHAUSTED_ACCOUNTS = 2;

const SAFE_HEADER_PATTERN =
  /^(retry-after|request-id|x-request-id|cf-ray|date|anthropic-ratelimit-|x-codex-|x-ratelimit-|x-reintersect-)/;

export interface ProviderFailure {
  readonly status: Option.Option<number>;
  readonly headers: ReadonlyMap<string, string>;
  readonly body: string;
  readonly error: APICallError;
}

const toHeaderMap = (headers: Record<string, string> | undefined) =>
  new Map(Object.entries(headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]));

export const readProviderFailure = (error: unknown): Option.Option<ProviderFailure> => {
  if (!APICallError.isInstance(error)) return Option.none();

  return Option.some({
    status: Option.fromNullable(error.statusCode),
    headers: toHeaderMap(error.responseHeaders),
    body: `${error.responseBody ?? ""}\n${error.message}`,
    error,
  });
};

export const projectProviderFailure = (failure: ProviderFailure) => ({
  tag: failure.error.name,
  url: failure.error.url.split("?")[0] ?? failure.error.url,
  status: Option.getOrUndefined(failure.status),
  headers: pipe(
    failure.headers,
    Array.fromIterable,
    Array.filter(([name]) => SAFE_HEADER_PATTERN.test(name)),
    Record.fromEntries,
  ),
});

export const providerFailureText = (failure: ProviderFailure) =>
  providerErrorText(failure.error.message);

export const header = (failure: ProviderFailure, name: string) =>
  Option.fromNullable(failure.headers.get(name)).pipe(
    Option.map((value) => value.trim()),
    Option.filter((value) => value.length > 0),
  );

export const numericHeader = (failure: ProviderFailure, name: string) =>
  header(failure, name).pipe(Option.map(Number), Option.filter(Number.isFinite));

export const exhaustedAccounts = (failure: ProviderFailure) =>
  numericHeader(failure, "x-reintersect-exhausted-accounts").pipe(
    Option.filter((count) => count >= MIN_EXHAUSTED_ACCOUNTS),
  );

export const retryAfterMillis = (failure: ProviderFailure) =>
  header(failure, "retry-after").pipe(
    Option.map((value) => Number.parseInt(value, 10)),
    Option.filter(Number.isFinite),
    Option.map((seconds) => Math.max(0, seconds) * 1000),
  );

export const millisUntil = (resetsAtSeconds: number, now: number) => {
  const remaining = Math.round(resetsAtSeconds * 1000 - now);

  return remaining <= 0
    ? Option.none()
    : Option.some(Math.min(remaining, UNIFIED_RESET_CAP_MILLIS));
};

export const hasStatus = (failure: ProviderFailure, status: number) =>
  Option.contains(failure.status, status);

export const statusAtLeast = (failure: ProviderFailure, floor: number) =>
  Option.exists(failure.status, (status) => status >= floor);
