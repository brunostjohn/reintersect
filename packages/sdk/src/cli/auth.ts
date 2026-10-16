import type { Redacted } from "effect";
import { Effect, Option } from "effect";
import { REINTERSECT_APP_RUNTIME_ROOT } from "#app/paths";
import { DEFAULT_BASE_URL } from "#clientConfig";
import { STAGING_RUNTIME_ROOT } from "./constants";
import { CliCredentials } from "./credentials";
import { CliEnvironment } from "./environment";
import { CliSignedOutError } from "./errors";

export interface CliAuth {
  readonly baseUrl: string;
  readonly apiKey: Redacted.Redacted<string>;
  readonly source: "environment" | "credentials";
}

const normalizeOrigin = (url: string) => url.replace(/\/+$/u, "");

export const requestedOrigin = Effect.gen(function* () {
  const environment = yield* CliEnvironment;

  return normalizeOrigin(Option.getOrElse(environment.baseUrl, () => DEFAULT_BASE_URL));
});

export const resolveCliAuth = Effect.gen(function* () {
  const environment = yield* CliEnvironment;
  const credentials = yield* CliCredentials;

  const baseUrl = yield* requestedOrigin;

  if (Option.isSome(environment.apiKey)) {
    return { baseUrl, apiKey: environment.apiKey.value, source: "environment" } satisfies CliAuth;
  }

  const stored = yield* credentials.read;

  return yield* Option.match(stored, {
    onNone: () => Effect.fail(new CliSignedOutError({ baseUrl })),
    onSome: (signedIn) =>
      Option.isNone(environment.baseUrl) || normalizeOrigin(signedIn.baseUrl) === baseUrl
        ? Effect.succeed({
            baseUrl: normalizeOrigin(signedIn.baseUrl),
            apiKey: signedIn.apiKey,
            source: "credentials",
          } satisfies CliAuth)
        : Effect.fail(new CliSignedOutError({ baseUrl, signedInTo: signedIn.baseUrl })),
  });
});

export const connectionOf = (auth: CliAuth) => ({
  baseUrl: auth.baseUrl,
  apiKey: Option.some(auth.apiKey),
});

export const runtimeRootFor = Effect.fn("cli.auth.runtimeRoot")(function* (baseUrl: string) {
  const environment = yield* CliEnvironment;

  return Option.getOrElse(environment.runtimeRoot, () =>
    normalizeOrigin(baseUrl) === DEFAULT_BASE_URL
      ? REINTERSECT_APP_RUNTIME_ROOT
      : STAGING_RUNTIME_ROOT,
  );
});
