import { type HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Effect, Option, type Schema } from "effect";
import { CodingGithubUnavailableError } from "#ai/tools/coding/errors";

export const GITHUB_API_BASE = "https://api.github.com";

const GITHUB_API_VERSION = "2022-11-28";

export const headers = (accessToken: string) => ({
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${accessToken}`,
  "X-GitHub-Api-Version": GITHUB_API_VERSION,
});

export const githubFailure =
  (operation: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.tapErrorCause((cause) =>
        Effect.logWarning("A GitHub coding operation failed", cause).pipe(
          Effect.annotateLogs({ operation }),
        ),
      ),
      Effect.mapError(
        () =>
          new CodingGithubUnavailableError({
            operation,
            message: `GitHub couldn't ${operation}.`,
          }),
      ),
    );

export const executeJson = Effect.fn("githubCodingRequests.executeJson")(function* <
  A,
  I,
  R,
>(options: {
  readonly client: HttpClient.HttpClient;
  readonly request: HttpClientRequest.HttpClientRequest;
  readonly schema: Schema.Schema<A, I, R>;
  readonly operation: string;
}) {
  return yield* options.client.execute(options.request).pipe(
    Effect.andThen(HttpClientResponse.filterStatusOk),
    Effect.andThen(HttpClientResponse.schemaBodyJson(options.schema)),
    Effect.tapErrorCause((cause) =>
      Effect.logWarning("A GitHub coding request failed", cause).pipe(
        Effect.annotateLogs({ operation: options.operation }),
      ),
    ),
    Effect.mapError(
      () =>
        new CodingGithubUnavailableError({
          operation: options.operation,
          message: `GitHub couldn't ${options.operation}.`,
        }),
    ),
  );
});

export const executeOptionalJson = Effect.fn("githubCodingRequests.executeOptionalJson")(function* <
  A,
  I,
  R,
>(options: {
  readonly client: HttpClient.HttpClient;
  readonly request: HttpClientRequest.HttpClientRequest;
  readonly schema: Schema.Schema<A, I, R>;
  readonly operation: string;
}) {
  const unavailable = () =>
    new CodingGithubUnavailableError({
      operation: options.operation,
      message: `GitHub couldn't ${options.operation}.`,
    });
  const response = yield* options.client
    .execute(options.request)
    .pipe(Effect.mapError(unavailable));
  if (response.status === 403 || response.status === 404) return Option.none<A>();
  if (response.status < 200 || response.status >= 300) return yield* unavailable();

  return Option.some(
    yield* HttpClientResponse.schemaBodyJson(options.schema)(response).pipe(
      Effect.mapError(unavailable),
    ),
  );
});
