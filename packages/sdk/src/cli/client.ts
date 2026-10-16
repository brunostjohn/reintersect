import type { ReintersectAppManifestInvalidError } from "@reintersect/api/apps";
import type { Redacted } from "effect";
import { HttpApiClient, HttpClient, HttpClientError, HttpClientRequest } from "@effect/platform";
import { ReintersectAppApi } from "@reintersect/api/apps";
import { Effect, Option, ParseResult, Predicate } from "effect";
import { CLI_NAME } from "./constants";
import {
  CliNetworkError,
  CliRequestFailedError,
  CliSessionRejectedError,
  CliUnexpectedResponseError,
} from "./errors";

export interface CliConnection {
  readonly baseUrl: string;
  readonly apiKey: Option.Option<Redacted.Redacted<string>>;
}

interface ApiFailure {
  readonly _tag: string;
  readonly message: string;
}

const SESSION_REJECTIONS = ["ReintersectAppTokenInvalidError", "ReintersectAppTokenMissingError"];

const isApiFailureValue = (error: unknown): error is ApiFailure =>
  Predicate.hasProperty(error, "_tag") &&
  Predicate.hasProperty(error, "message") &&
  Predicate.isString(error._tag) &&
  Predicate.isString(error.message) &&
  error._tag.startsWith("Reintersect");

const isApiFailure = <E>(error: E): error is Extract<E, ApiFailure> => isApiFailureValue(error);

const isSessionRejection = <E>(error: E): error is Extract<E, ApiFailure> =>
  isApiFailureValue(error) && SESSION_REJECTIONS.includes(error._tag);

const isClientError = <E>(error: E): error is Extract<E, HttpClientError.HttpClientError> =>
  HttpClientError.isHttpClientError(error);

const isParseError = <E>(error: E): error is Extract<E, ParseResult.ParseError> =>
  ParseResult.isParseError(error);

const clientFailure = (connection: CliConnection) => (error: HttpClientError.HttpClientError) =>
  error._tag === "RequestError" && error.reason === "Transport"
    ? new CliNetworkError({ url: connection.baseUrl })
    : new CliUnexpectedResponseError({
        status: error._tag === "ResponseError" ? error.response.status : undefined,
      });

export const makeCliClient = (connection: CliConnection) =>
  HttpApiClient.make(ReintersectAppApi, {
    baseUrl: connection.baseUrl,
    transformClient: (client) =>
      client.pipe(
        HttpClient.mapRequest(HttpClientRequest.setHeader("user-agent", `${CLI_NAME}-cli`)),
        HttpClient.mapRequest((request) =>
          Option.match(connection.apiKey, {
            onNone: () => request,
            onSome: (apiKey) => HttpClientRequest.bearerToken(request, apiKey),
          }),
        ),
      ),
  });

export type CliClient = Effect.Effect.Success<ReturnType<typeof makeCliClient>>;

export const withRequestFailures =
  (connection: CliConnection) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.catchIf(isClientError, (error) => Effect.fail(clientFailure(connection)(error))),
      Effect.catchIf(isParseError, () => Effect.fail(new CliUnexpectedResponseError({}))),
      Effect.catchIf(isSessionRejection, (error) =>
        Effect.fail(new CliSessionRejectedError({ detail: error.message })),
      ),
    );

export const toRequestFailure = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.catchIf(isApiFailure, (error) =>
      Effect.fail(new CliRequestFailedError({ tag: error._tag, detail: error.message })),
    ),
  );

export const manifestInvalidFailure = (error: ReintersectAppManifestInvalidError) =>
  Effect.fail(
    new CliRequestFailedError({
      tag: error._tag,
      detail:
        error.path.length === 0
          ? error.message
          : `${error.message} (manifest.${error.path.join(".")})`,
    }),
  );
