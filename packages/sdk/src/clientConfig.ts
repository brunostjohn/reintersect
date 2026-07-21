import type { ReintersectClientOptions, ReintersectResolvedClientOptions } from "./types";
import { Either, Predicate } from "effect";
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

  const fetchImplementation = options.fetch ?? globalThis.fetch;
  if (typeof fetchImplementation !== "function") {
    return Either.left(
      new ReintersectSdkMissingFetchError({
        ...reintersectSdkErrorFields("Pass a Fetch-compatible implementation.", ["fetch"]),
      }),
    );
  }

  return Either.map(
    parseBaseUrl(
      options.baseUrl ?? environmentVariable("REINTERSECT_BASE_URL") ?? DEFAULT_BASE_URL,
    ),
    (baseUrl) => ({
      apiKey,
      baseUrl,
      fetch: fetchImplementation,
    }),
  );
};
