import type {
  HexclaveQueryOptions,
  HexclaveQueryResult,
  HexclaveSendOptions,
  HexclaveSession,
} from "./types";
import {
  FetchHttpClient,
  Headers,
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import { Array, Config, Duration, Effect, Option, Redacted, Schedule } from "effect";
import {
  HEXCLAVE_API_ORIGIN,
  HEXCLAVE_API_VERSION_PATH,
  HEXCLAVE_BETTER_AUTH_PROVIDER_ID,
  HEXCLAVE_EXCHANGE_TIMEOUT,
  HEXCLAVE_KNOWN_ERROR_HEADER,
  HEXCLAVE_QUERY_BACKOFF,
  HEXCLAVE_QUERY_RETRIES,
  HEXCLAVE_QUERY_TIMEOUT,
  HEXCLAVE_QUERY_TIMEOUT_GRACE,
  HEXCLAVE_SECRET_SERVER_KEY_HEADER,
} from "./constants";
import {
  HexclaveConfigurationError,
  hexclaveInvalidResponse,
  hexclaveNetworkError,
  hexclaveStatusError,
  hexclaveTimeout,
} from "./errors";
import { HexclaveExternalTokenResponseSchema, hexclaveQueryResponseSchema } from "./schema";

const transientQueryRetry = Schedule.exponential(HEXCLAVE_QUERY_BACKOFF).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(HEXCLAVE_QUERY_RETRIES)),
);

const isSuccessStatus = (status: number) => status >= 200 && status < 300;

export class Hexclave extends Effect.Service<Hexclave>()("@reintersect/effect/services/Hexclave", {
  effect: Effect.gen(function* () {
    const config = yield* Config.all({
      apiUrl: Config.string("HEXCLAVE_API_URL").pipe(Config.withDefault(HEXCLAVE_API_ORIGIN)),
      projectId: Config.string("HEXCLAVE_PROJECT_ID"),
      secretServerKey: Config.redacted("HEXCLAVE_SECRET_SERVER_KEY"),
    }).pipe(
      Effect.mapError(
        () =>
          new HexclaveConfigurationError({ message: "The Hexclave configuration is unavailable" }),
      ),
    );
    const httpClient = yield* HttpClient.HttpClient;

    const http = HttpClient.mapRequest(
      httpClient,
      HttpClientRequest.setHeaders({
        accept: "application/json",
        "x-hexclave-access-type": "server",
        "x-hexclave-project-id": config.projectId,
        [HEXCLAVE_SECRET_SERVER_KEY_HEADER]: Redacted.value(config.secretServerKey),
      }),
    );
    const apiUrl = (path: string) => `${config.apiUrl}${HEXCLAVE_API_VERSION_PATH}${path}`;

    const send = Effect.fn("hexclave.send")(function* <A, I>({
      operation,
      request,
      schema,
      timeout,
    }: HexclaveSendOptions<A, I>) {
      yield* Effect.annotateCurrentSpan("hexclave.operation", operation);

      return yield* http.execute(request).pipe(
        Effect.locallyWith(
          Headers.currentRedactedNames,
          Array.append(HEXCLAVE_SECRET_SERVER_KEY_HEADER),
        ),
        Effect.catchTags({
          RequestError: (error) =>
            error.reason === "Transport"
              ? Effect.fail(hexclaveNetworkError(operation))
              : Effect.die(error),
          ResponseError: (error) =>
            Effect.fail(hexclaveInvalidResponse(operation, error.response.status)),
        }),
        Effect.tap((response) => Effect.annotateCurrentSpan("hexclave.status", response.status)),
        Effect.flatMap((response) =>
          Effect.if(isSuccessStatus(response.status), {
            onTrue: () =>
              HttpClientResponse.schemaBodyJson(schema)(response).pipe(
                Effect.mapError(() => hexclaveInvalidResponse(operation, response.status)),
              ),
            onFalse: () =>
              Effect.fail(
                hexclaveStatusError({
                  operation,
                  status: response.status,
                  code: Headers.get(response.headers, HEXCLAVE_KNOWN_ERROR_HEADER),
                }),
              ),
          }),
        ),
        Effect.timeoutFail({ duration: timeout, onTimeout: () => hexclaveTimeout(operation) }),
      );
    });

    const exchangeBetterAuthToken = Effect.fn("hexclave.exchangeBetterAuthToken")(function* (
      token: Redacted.Redacted<string>,
    ) {
      const exchanged = yield* send({
        operation: "exchangeToken",
        request: HttpClientRequest.post(apiUrl("/auth/external/token")).pipe(
          HttpClientRequest.bodyUnsafeJson({
            provider_id: HEXCLAVE_BETTER_AUTH_PROVIDER_ID,
            token: Redacted.value(token),
          }),
        ),
        schema: HexclaveExternalTokenResponseSchema,
        timeout: HEXCLAVE_EXCHANGE_TIMEOUT,
      });
      yield* Effect.annotateCurrentSpan({
        "hexclave.user_id": exchanged.user_id,
        "hexclave.is_new_user": exchanged.is_new_user,
      });

      return {
        accessToken: exchanged.access_token,
        sessionId: exchanged.session_id,
        userId: exchanged.user_id,
        isNewUser: exchanged.is_new_user,
      } satisfies HexclaveSession;
    });

    const query = Effect.fn("hexclave.query")(function* <A, I>(
      options: HexclaveQueryOptions<A, I>,
    ) {
      const timeout = Duration.decode(options.timeout ?? HEXCLAVE_QUERY_TIMEOUT);

      const response = yield* send({
        operation: "query",
        request: HttpClientRequest.post(apiUrl("/analytics/query")).pipe(
          HttpClientRequest.bodyUnsafeJson({
            query: options.sql,
            params: options.params ?? {},
            timeout_ms: Duration.toMillis(timeout),
            include_all_branches: false,
          }),
        ),
        schema: hexclaveQueryResponseSchema(options.row),
        timeout: Duration.sum(timeout, HEXCLAVE_QUERY_TIMEOUT_GRACE),
      }).pipe(Effect.retry({ schedule: transientQueryRetry, while: (error) => error.retryable }));
      const rows = Array.filterMap(response.result, Option.fromNullable);
      yield* Effect.annotateCurrentSpan({
        "hexclave.query_id": response.query_id,
        "hexclave.row_count": rows.length,
      });

      return { rows, queryId: response.query_id } satisfies HexclaveQueryResult<A>;
    });

    return { exchangeBetterAuthToken, query } as const;
  }),
  dependencies: [FetchHttpClient.layer],
}) {}
