import { HttpApiError, HttpClientError } from "@effect/platform";
import {
  REINTERSECT_API_UNKNOWN_ERROR_MESSAGE,
  ReintersectApiUnknownError,
} from "@reintersect/api";
import { Data, Duration, Effect, Match, Option, ParseResult, pipe, Schema } from "effect";
import {
  ReintersectSdkInvalidInputError,
  ReintersectSdkInvalidResponseError,
  ReintersectSdkNetworkError,
  ReintersectSdkTimeoutError,
  reintersectSdkErrorFields,
} from "./errors";

export const DEFAULT_REQUEST_TIMEOUT_MILLISECONDS = 30_000;
export const DEFAULT_ASSET_TIMEOUT_MILLISECONDS = 5 * 60_000;

const parseUrl = Option.liftThrowable((value: string) => new URL(value));

const sanitizeUrl = (value: string) =>
  pipe(
    parseUrl(value),
    Option.map((url) => `${url.origin}${url.pathname}`),
    Option.getOrElse(() => value.split(/[?#]/u, 1)[0] ?? value),
  );

export const makeReintersectApiUnknownError = (status: number) =>
  new ReintersectApiUnknownError({
    message: REINTERSECT_API_UNKNOWN_ERROR_MESSAGE,
    path: Data.tuple(),
    status,
  });

const mapClientError = (error: HttpClientError.HttpClientError) =>
  Match.value(error).pipe(
    Match.tag("RequestError", (requestError) =>
      requestError.reason === "Transport"
        ? new ReintersectSdkNetworkError({
            ...reintersectSdkErrorFields("The request could not reach Reintersect."),
            method: requestError.request.method,
            url: sanitizeUrl(requestError.request.url),
          })
        : new ReintersectSdkInvalidResponseError({
            ...reintersectSdkErrorFields("The SDK could not encode the request."),
            reason: "request-encoding",
          }),
    ),
    Match.tag("ResponseError", (responseError) => {
      const { status } = responseError.response;
      if (responseError.reason === "Decode" && (status < 200 || status >= 300)) {
        return makeReintersectApiUnknownError(status);
      }

      return new ReintersectSdkInvalidResponseError({
        ...reintersectSdkErrorFields(
          responseError.reason === "StatusCode"
            ? `Reintersect returned the unexpected status ${status}.`
            : "Reintersect returned an invalid response body.",
        ),
        reason: responseError.reason === "StatusCode" ? "unexpected-status" : "invalid-body",
        status,
      });
    }),
    Match.exhaustive,
  );

export const mapReintersectTransport = Effect.fn("ReintersectTransport.map")(
  <A, E, R>(
    effect: Effect.Effect<
      A,
      | E
      | HttpApiError.HttpApiDecodeError
      | HttpClientError.HttpClientError
      | ParseResult.ParseError,
      R
    >,
  ) =>
    effect.pipe(
      Effect.catchIf(HttpClientError.isHttpClientError, (error) =>
        Effect.fail(mapClientError(error)),
      ),
      Effect.catchIf(ParseResult.isParseError, () =>
        Effect.fail(
          new ReintersectSdkInvalidResponseError({
            ...reintersectSdkErrorFields("Reintersect returned an invalid response body."),
            reason: "invalid-body",
          }),
        ),
      ),
      Effect.catchIf(Schema.is(HttpApiError.HttpApiDecodeError), () =>
        Effect.fail(
          new ReintersectSdkInvalidInputError({
            ...reintersectSdkErrorFields("The request input is invalid."),
          }),
        ),
      ),
    ),
);

export const withReintersectTimeout = Effect.fn("ReintersectTransport.timeout")(
  <A, E, R>(effect: Effect.Effect<A, E, R>, operation: string, timeoutMilliseconds: number) =>
    effect.pipe(
      Effect.timeoutFail({
        duration: Duration.millis(timeoutMilliseconds),
        onTimeout: () =>
          new ReintersectSdkTimeoutError({
            ...reintersectSdkErrorFields(`The ${operation} operation timed out.`),
            operation,
            timeoutMilliseconds,
          }),
      }),
    ),
);

export const runReintersectRequest = Effect.fn("ReintersectTransport.request")(
  <A, E, R>(
    effect: Effect.Effect<
      A,
      | E
      | HttpApiError.HttpApiDecodeError
      | HttpClientError.HttpClientError
      | ParseResult.ParseError,
      R
    >,
    operation: string,
    timeoutMilliseconds = DEFAULT_REQUEST_TIMEOUT_MILLISECONDS,
  ) =>
    mapReintersectTransport(effect).pipe((request) =>
      withReintersectTimeout(request, operation, timeoutMilliseconds),
    ),
);
