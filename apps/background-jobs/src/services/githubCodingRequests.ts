import type { CodingGithubRejection } from "#ai/tools/coding/errors";
import {
  type HttpClient,
  HttpClientError,
  type HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Effect, Either, Match, Option, Schema } from "effect";
import { CodingGithubUnavailableError } from "#ai/tools/coding/errors";

export const GITHUB_API_BASE = "https://api.github.com";

const GITHUB_API_VERSION = "2022-11-28";

const GITHUB_UNAUTHORIZED = 401;
const GITHUB_FORBIDDEN = 403;
const GITHUB_NOT_FOUND = 404;
const GITHUB_TOO_MANY_REQUESTS = 429;
const GITHUB_OK_LOWER = 200;
const GITHUB_OK_UPPER = 300;
const GITHUB_CLIENT_ERROR_UPPER = 500;
const GITHUB_DETAIL_LIMIT = 600;

const GITHUB_REJECTED_CREDENTIAL =
  /bad credentials|credentials.*(revoked|expired)|token.*(revoked|expired)|installation has been suspended/iu;
const GITHUB_RATE_LIMITED = /rate limit/iu;

const RATE_LIMITED_RECOVERY =
  "GitHub is rate limiting these requests. Wait a few minutes before trying again, and don't retry in a loop.";
const REFUSED_RECOVERY =
  "GitHub refused this request, so retrying it unchanged won't help. Fix what GitHub reported, or tell the user what it said.";

const GithubErrorEntry = Schema.Union(
  Schema.String,
  Schema.Struct({ message: Schema.optional(Schema.String) }),
);

const GithubErrorBody = Schema.parseJson(
  Schema.Struct({
    message: Schema.String,
    errors: Schema.optional(Schema.Array(GithubErrorEntry)),
  }),
);

const errorEntryText = Match.type<typeof GithubErrorEntry.Type>().pipe(
  Match.when(Match.string, (text) => Option.some(text)),
  Match.orElse(({ message }) => Option.fromNullable(message)),
);

export interface GithubReply {
  readonly status: number;
  readonly detail: Option.Option<string>;
}

const githubErrorDetail = (body: string) =>
  Either.match(Schema.decodeUnknownEither(GithubErrorBody)(body), {
    onLeft: () => Option.none<string>(),
    onRight: ({ message, errors = [] }) =>
      Option.some(
        redactSecrets([message, ...Array.filterMap(errors, errorEntryText)].join(" ")).slice(
          0,
          GITHUB_DETAIL_LIMIT,
        ),
      ),
  });

const replyText = ({ status, detail }: GithubReply) =>
  Option.match(detail, {
    onNone: () => `GitHub replied ${status}.`,
    onSome: (text) => `GitHub replied ${status}: ${text}`,
  });

const replyRecovery = ({ status, detail }: GithubReply) => {
  if (
    status === GITHUB_TOO_MANY_REQUESTS ||
    Option.exists(detail, (text) => GITHUB_RATE_LIMITED.test(text))
  )
    return { suggestedRecovery: RATE_LIMITED_RECOVERY };
  if (status >= 400 && status < GITHUB_CLIENT_ERROR_UPPER)
    return { suggestedRecovery: REFUSED_RECOVERY };

  return {};
};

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

const recoveryFields = (
  rejection: Option.Option<CodingGithubRejection>,
  reply: Option.Option<GithubReply>,
) =>
  Option.contains(rejection, "unauthorized")
    ? {}
    : Option.match(reply, { onNone: () => ({}), onSome: replyRecovery });

export const githubUnavailable = (
  operation: string,
  rejection: Option.Option<CodingGithubRejection>,
  reply: Option.Option<GithubReply> = Option.none(),
) =>
  new CodingGithubUnavailableError({
    operation,
    message: Option.match(reply, {
      onNone: () => `GitHub couldn't ${operation}.`,
      onSome: (answered) => `GitHub couldn't ${operation}. ${replyText(answered)}`,
    }),
    ...Option.match(rejection, { onNone: () => ({}), onSome: rejectionFields }),
    ...recoveryFields(rejection, reply),
  });

interface GithubResponseFailure {
  readonly rejection: CodingGithubRejection;
  readonly reply: GithubReply;
}

const responseFailure = (response: HttpClientResponse.HttpClientResponse) =>
  response.text.pipe(
    Effect.orElseSucceed(() => ""),
    Effect.map(
      (body): GithubResponseFailure => ({
        rejection: githubRejectionOf({ body, status: response.status }),
        reply: { status: response.status, detail: githubErrorDetail(body) },
      }),
    ),
  );

const failureOf = (response: HttpClientResponse.HttpClientResponse) =>
  response.status >= GITHUB_OK_LOWER && response.status < GITHUB_OK_UPPER
    ? Effect.succeedNone
    : responseFailure(response).pipe(Effect.asSome);

const unavailableFrom = (operation: string, failure: Option.Option<GithubResponseFailure>) =>
  githubUnavailable(
    operation,
    Option.map(failure, ({ rejection }) => rejection),
    Option.map(failure, ({ reply }) => reply),
  );

const failureFromError = (error: unknown) =>
  error instanceof HttpClientError.ResponseError
    ? failureOf(error.response)
    : Effect.succeed(Option.none<GithubResponseFailure>());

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
        failureFromError(error).pipe(
          Effect.flatMap((failure) => Effect.fail(unavailableFrom(operation, failure))),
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
        failureOf(error.response).pipe(
          Effect.flatMap((failure) => Effect.fail(unavailableFrom(options.operation, failure))),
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
  readonly missingStatuses?: ReadonlyArray<number>;
}) {
  const missingStatuses = options.missingStatuses ?? [GITHUB_FORBIDDEN, GITHUB_NOT_FOUND];
  const unavailable = () => githubUnavailable(options.operation, Option.none());
  const response = yield* options.client
    .execute(options.request)
    .pipe(Effect.mapError(unavailable));
  if (Array.contains(missingStatuses, response.status)) return Option.none<A>();

  if (response.status < GITHUB_OK_LOWER || response.status >= GITHUB_OK_UPPER) {
    const failure = yield* failureOf(response);

    return yield* unavailableFrom(options.operation, failure);
  }

  return Option.some(
    yield* HttpClientResponse.schemaBodyJson(options.schema)(response).pipe(
      Effect.mapError(unavailable),
    ),
  );
});
