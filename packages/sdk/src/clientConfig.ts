import type {
  ReintersectClientOptions,
  ReintersectResolvedClientOptions,
  ReintersectStreamOptions,
} from "./types";
import { Array, Either, Predicate, pipe } from "effect";
import {
  ReintersectSdkInvalidConfigurationError,
  ReintersectSdkMissingApiKeyError,
  ReintersectSdkMissingFetchError,
  reintersectSdkErrorFields,
} from "./errors";

export const DEFAULT_BASE_URL = "https://api.reintersect.com";

const environmentVariable = (name: string) => {
  const processValue: unknown = Reflect.get(globalThis, "process");
  if (!(Predicate.isRecord(processValue) && Predicate.isRecord(processValue.env))) {
    return undefined;
  }

  const value = processValue.env[name];
  return typeof value === "string" ? value : undefined;
};

const parseBaseUrl = (value: string | URL) =>
  Either.try({
    try: () => new URL(value).toString().replace(/\/+$/u, ""),
    catch: () =>
      new ReintersectSdkInvalidConfigurationError({
        ...reintersectSdkErrorFields("The base URL is invalid.", ["baseUrl"]),
        field: "baseUrl",
        value: String(value),
      }),
  });

const resolveFetch = (fetchImplementation = globalThis.fetch) =>
  typeof fetchImplementation === "function"
    ? Either.right(fetchImplementation)
    : Either.left(
        new ReintersectSdkMissingFetchError({
          ...reintersectSdkErrorFields("Pass a Fetch-compatible implementation.", ["fetch"]),
        }),
      );

const LOOPBACK_HOSTNAMES = ["localhost", "127.0.0.1", "::1", "[::1]"];

const invalidStreamUrl = (message: string) =>
  new ReintersectSdkInvalidConfigurationError({
    ...reintersectSdkErrorFields(message, ["url"]),
    field: "url",
    value: "[redacted]",
  });

const isSecureStreamUrl = (url: URL) =>
  url.protocol === "https:" ||
  (url.protocol === "http:" && Array.contains(LOOPBACK_HOSTNAMES, url.hostname));

const parseStreamUrl = (value: string) =>
  pipe(
    Either.try({
      try: () => new URL(value),
      catch: () => invalidStreamUrl("The stream URL is invalid."),
    }),
    Either.filterOrLeft(isSecureStreamUrl, () =>
      invalidStreamUrl("The stream URL must use https."),
    ),
    Either.map((url) => url.toString()),
  );

export const resolveReintersectStreamOptions = (options: ReintersectStreamOptions) =>
  Either.all({ fetch: resolveFetch(options.fetch), url: parseStreamUrl(options.url) });

export const resolveReintersectClientOptions = (
  options: ReintersectClientOptions,
): Either.Either<
  ReintersectResolvedClientOptions,
  | ReintersectSdkMissingApiKeyError
  | ReintersectSdkMissingFetchError
  | ReintersectSdkInvalidConfigurationError
> => {
  const apiKey = (options.apiKey ?? environmentVariable("REINTERSECT_API_KEY"))?.trim();
  if (!apiKey) {
    return Either.left(
      new ReintersectSdkMissingApiKeyError({
        ...reintersectSdkErrorFields(
          "Pass apiKey or set REINTERSECT_API_KEY in a Node-like environment.",
          ["apiKey"],
        ),
      }),
    );
  }

  return Either.flatMap(resolveFetch(options.fetch), (fetchImplementation) =>
    Either.map(
      parseBaseUrl(
        options.baseUrl ?? environmentVariable("REINTERSECT_BASE_URL") ?? DEFAULT_BASE_URL,
      ),
      (baseUrl) => ({
        apiKey,
        baseUrl,
        fetch: fetchImplementation,
      }),
    ),
  );
};
