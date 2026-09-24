import type { CodingGithubRejection } from "#ai/tools/coding/errors";
import {
  type HttpClient,
  HttpClientError,
  type HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import { Effect, Match, Option, type Schema } from "effect";
import { CodingGithubUnavailableError } from "#ai/tools/coding/errors";

export const GITHUB_API_BASE = "https://api.github.com";

const GITHUB_API_VERSION = "2022-11-28";

const GITHUB_UNAUTHORIZED = 401;
const GITHUB_FORBIDDEN = 403;
const GITHUB_NOT_FOUND = 404;
const GITHUB_OK_LOWER = 200;
const GITHUB_OK_UPPER = 300;

const GITHUB_REJECTED_CREDENTIAL =
  /bad credentials|credentials.*(revoked|expired)|token.*(revoked|expired)|installation has been suspended/iu;

interface GithubRejectionOptions {
  readonly body: string;
  readonly status: number;
}

const githubRejectionOf = ({ body, status }: GithubRejectionOptions) =>
  Match.value(status).pipe(
    Match.when(GITHUB_UNAUTHORIZED, (): CodingGithubRejection => "unauthorized"),
    Match.when(
      GITHUB_FORBIDDEN,
      (): CodingGithubRejection =>
        GITHUB_REJECTED_CREDENTIAL.test(body) ? "unauthorized" : "forbidden",
    ),
    Match.when(GITHUB_NOT_FOUND, (): CodingGithubRejection => "not_found"),
    Match.orElse((): CodingGithubRejection => "unavailable"),
  );

const rejectionFields = (rejection: CodingGithubRejection) =>
  rejection === "unauthorized"
    ? { code: "GITHUB_NOT_CONNECTED" as const, rejection }
    : { rejection };

export const githubUnavailable = (
  operation: string,
  rejection: Option.Option<CodingGithubRejection>,
) =>
  new CodingGithubUnavailableError({
    operation,
    message: `GitHub couldn't ${operation}.`,
    ...Option.match(rejection, { onNone: () => ({}), onSome: rejectionFields }),
  });

const rejectionOf = (response: HttpClientResponse.HttpClientResponse) =>
  response.status >= GITHUB_OK_LOWER && response.status < GITHUB_OK_UPPER
    ? Effect.succeedNone
    : response.text.pipe(
        Effect.orElseSucceed(() => ""),
        Effect.map((body) => Option.some(githubRejectionOf({ body, status: response.status }))),
      );

const failureRejection = (error: unknown) =>
  error instanceof HttpClientError.ResponseError
    ? rejectionOf(error.response)
    : Effect.succeed(Option.none<CodingGithubRejection>());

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
      Effect.catchAll((error) =>
        failureRejection(error).pipe(
          Effect.flatMap((rejection) => Effect.fail(githubUnavailable(operation, rejection))),
        ),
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
    Effect.catchTags({
      ResponseError: (error) =>
        rejectionOf(error.response).pipe(
          Effect.flatMap((rejection) =>
            Effect.fail(githubUnavailable(options.operation, rejection)),
          ),
        ),
      RequestError: () => Effect.fail(githubUnavailable(options.operation, Option.none())),
      ParseError: () => Effect.fail(githubUnavailable(options.operation, Option.none())),
    }),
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
  const unavailable = () => githubUnavailable(options.operation, Option.none());
  const response = yield* options.client
    .execute(options.request)
    .pipe(Effect.mapError(unavailable));
  if (response.status === GITHUB_FORBIDDEN || response.status === GITHUB_NOT_FOUND)
    return Option.none<A>();

  if (response.status < GITHUB_OK_LOWER || response.status >= GITHUB_OK_UPPER) {
    const rejection = yield* rejectionOf(response);

    return yield* githubUnavailable(options.operation, rejection);
  }

  return Option.some(
    yield* HttpClientResponse.schemaBodyJson(options.schema)(response).pipe(
      Effect.mapError(unavailable),
    ),
  );
});
