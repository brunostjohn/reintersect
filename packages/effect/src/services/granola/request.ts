import type { UrlParams } from "@effect/platform";
import type { Schema as SchemaNamespace } from "effect";
import { type HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Effect, Match, Redacted, Schedule } from "effect";
import {
  GRANOLA_API_ORIGIN,
  GRANOLA_API_VERSION_PATH,
  GRANOLA_RATE_LIMIT_BACKOFF,
  GRANOLA_RATE_LIMIT_RETRIES,
} from "#services/granola/constants";
import {
  GranolaBadRequestError,
  type GranolaError,
  GranolaForbiddenError,
  GranolaInvalidResponseError,
  GranolaNotFoundError,
  GranolaRateLimitedError,
  GranolaUnauthorizedError,
  GranolaUnavailableError,
} from "#services/granola/errors";

export const GRANOLA_RATE_LIMITED_STATUS = 429;

export const granolaUrl = (path: string) =>
  `${GRANOLA_API_ORIGIN}${GRANOLA_API_VERSION_PATH}${path}`;

const authorized = (apiKey: Redacted.Redacted<string>) =>
  HttpClientRequest.setHeaders({
    Accept: "application/json",
    Authorization: `Bearer ${Redacted.value(apiKey)}`,
  });

export const granolaStatusFailure = (endpoint: string, status: number): GranolaError =>
  Match.value(status).pipe(
    Match.when(400, () => new GranolaBadRequestError({ endpoint, status })),
    Match.when(401, () => new GranolaUnauthorizedError({ endpoint, status })),
    Match.when(403, () => new GranolaForbiddenError({ endpoint, status })),
    Match.when(404, () => new GranolaNotFoundError({ endpoint, status })),
    Match.when(
      GRANOLA_RATE_LIMITED_STATUS,
      () => new GranolaRateLimitedError({ endpoint, status }),
    ),
    Match.orElse(() => new GranolaUnavailableError({ endpoint, status })),
  );

const rateLimitSchedule = Schedule.exponential(GRANOLA_RATE_LIMIT_BACKOFF).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(GRANOLA_RATE_LIMIT_RETRIES)),
  Schedule.whileInput(
    (response: HttpClientResponse.HttpClientResponse) =>
      response.status === GRANOLA_RATE_LIMITED_STATUS,
  ),
  Schedule.passthrough,
);

export interface GranolaSendOptions {
  readonly apiKey: Redacted.Redacted<string>;
  readonly endpoint: string;
  readonly request: HttpClientRequest.HttpClientRequest;
}

export const granolaGet = (path: string, params: UrlParams.Input) =>
  HttpClientRequest.get(granolaUrl(path)).pipe(HttpClientRequest.setUrlParams(params));

export const granolaRequests = (http: HttpClient.HttpClient) => {
  const execute = Effect.fn("granola.client.execute")(
    ({ apiKey, endpoint, request }: GranolaSendOptions) => {
      const attempt = http
        .execute(authorized(apiKey)(request))
        .pipe(Effect.mapError(() => new GranolaUnavailableError({ endpoint })));

      return request.method === "GET" ? Effect.repeat(attempt, rateLimitSchedule) : attempt;
    },
  );

  const decode = <A, I>(
    schema: SchemaNamespace.Schema<A, I>,
    endpoint: string,
    response: HttpClientResponse.HttpClientResponse,
  ): Effect.Effect<A, GranolaError> =>
    HttpClientResponse.schemaBodyJson(schema)(response).pipe(
      Effect.mapError(() => new GranolaInvalidResponseError({ endpoint, status: response.status })),
    );

  const json =
    <A, I>(schema: SchemaNamespace.Schema<A, I>, expected: number) =>
    (options: GranolaSendOptions): Effect.Effect<A, GranolaError> =>
      execute(options).pipe(
        Effect.flatMap((response) =>
          response.status === expected
            ? decode(schema, options.endpoint, response)
            : Effect.fail(granolaStatusFailure(options.endpoint, response.status)),
        ),
      );

  return { decode, execute, json } as const;
};

export type GranolaRequests = ReturnType<typeof granolaRequests>;
