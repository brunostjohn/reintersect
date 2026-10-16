import {
  HttpClient,
  HttpClientError,
  type HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  ConfigProvider,
  Effect,
  Exit,
  Fiber,
  Layer,
  Redacted,
  Schema,
  TestClock,
  Tracer,
} from "effect";
import { HexclaveConfigurationError, HexclaveError } from "./errors";
import { Hexclave } from "./service";

const API_URL = "https://hexclave.test";

const HEXCLAVE_CONFIG = new Map([
  ["HEXCLAVE_API_URL", API_URL],
  ["HEXCLAVE_PROJECT_ID", "project-1"],
  ["HEXCLAVE_SECRET_SERVER_KEY", "ssk_test"],
]);

const jsonResponse = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

const requestJson = (request: HttpClientRequest.HttpClientRequest) =>
  request.body._tag === "Uint8Array"
    ? JSON.parse(new TextDecoder().decode(request.body.body))
    : null;

const hexclaveLayer = (client: HttpClient.HttpClient) =>
  Hexclave.DefaultWithoutDependencies.pipe(
    Layer.provide(Layer.succeed(HttpClient.HttpClient, client)),
  );

const withHexclave = (
  sent: Array<HttpClientRequest.HttpClientRequest>,
  reply: (attempt: number) => Response,
) =>
  hexclaveLayer(
    HttpClient.make((request) => {
      sent.push(request);

      return Effect.succeed(HttpClientResponse.fromWeb(request, reply(sent.length)));
    }),
  );

const withRecordedSpans = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const native = yield* Effect.tracer;

    const spans: Array<Tracer.Span> = [];
    const recording = Tracer.make({
      span: (...args) => {
        const span = native.span(...args);
        spans.push(span);
        return span;
      },
      context: (f, fiber) => native.context(f, fiber),
    });
    const result = yield* Effect.withTracer(effect, recording);

    return { result, spans };
  });

const run = <A, E>(effect: Effect.Effect<A, E, Hexclave>, layer: Layer.Layer<Hexclave, unknown>) =>
  effect.pipe(
    Effect.provide(layer),
    Effect.withConfigProvider(ConfigProvider.fromMap(HEXCLAVE_CONFIG)),
  );

const EventCount = Schema.Struct({ event_type: Schema.String, events: Schema.Number });

describe("Hexclave", () => {
  it.effect("exchanges a Better Auth token for a Hexclave session with server credentials", () =>
    Effect.gen(function* () {
      const sent: Array<HttpClientRequest.HttpClientRequest> = [];
      const layer = withHexclave(sent, () =>
        jsonResponse(200, {
          access_token: "hexclave-access",
          session_id: "session-1",
          user_id: "user-1",
          is_new_user: true,
        }),
      );

      const session = yield* run(
        Effect.flatMap(Hexclave, (hexclave) =>
          hexclave.exchangeBetterAuthToken(Redacted.make("better-auth-jwt")),
        ),
        layer,
      );

      expect(session).toMatchObject({ sessionId: "session-1", userId: "user-1", isNewUser: true });
      expect(Redacted.value(session.accessToken)).toBe("hexclave-access");
      expect(sent).toHaveLength(1);
      expect(sent[0]?.method).toBe("POST");
      expect(sent[0]?.url).toBe(`${API_URL}/api/v1/auth/external/token`);
      expect(sent[0]?.headers).toMatchObject({
        "x-hexclave-access-type": "server",
        "x-hexclave-project-id": "project-1",
        "x-hexclave-secret-server-key": "ssk_test",
      });
      expect(requestJson(sent[0] as HttpClientRequest.HttpClientRequest)).toStrictEqual({
        provider_id: "better-auth-integration",
        token: "better-auth-jwt",
      });
    }),
  );

  it.effect("sends a token exchange once and reports the Hexclave error code", () =>
    Effect.gen(function* () {
      const sent: Array<HttpClientRequest.HttpClientRequest> = [];
      const layer = withHexclave(sent, () =>
        jsonResponse(
          400,
          { code: "INVALID_EXTERNAL_AUTH_TOKEN", error: "The token is invalid" },
          { "x-hexclave-known-error": "INVALID_EXTERNAL_AUTH_TOKEN" },
        ),
      );

      const exit = yield* run(
        Effect.flatMap(Hexclave, (hexclave) =>
          hexclave.exchangeBetterAuthToken(Redacted.make("expired-jwt")),
        ),
        layer,
      ).pipe(Effect.exit);

      expect(exit).toStrictEqual(
        Exit.fail(
          new HexclaveError({
            operation: "exchangeToken",
            reason: "Rejected",
            retryable: false,
            status: 400,
            code: "INVALID_EXTERNAL_AUTH_TOKEN",
            message: "Hexclave rejected exchangeToken with status 400",
          }),
        ),
      );
      expect(sent).toHaveLength(1);
    }),
  );

  it.effect("runs a read-only query and decodes its rows", () =>
    Effect.gen(function* () {
      const sent: Array<HttpClientRequest.HttpClientRequest> = [];
      const layer = withHexclave(sent, () =>
        jsonResponse(200, {
          result: [{ event_type: "$click", events: 12 }, null],
          query_id: "query-1",
        }),
      );

      const result = yield* run(
        Effect.flatMap(Hexclave, (hexclave) =>
          hexclave.query({
            sql: "SELECT event_type, count() AS events FROM events WHERE event_type = {type:String} GROUP BY event_type",
            params: { type: "$click" },
            row: EventCount,
          }),
        ),
        layer,
      );

      expect(result).toStrictEqual({
        rows: [{ event_type: "$click", events: 12 }],
        queryId: "query-1",
      });
      expect(sent[0]?.url).toBe(`${API_URL}/api/v1/analytics/query`);
      expect(requestJson(sent[0] as HttpClientRequest.HttpClientRequest)).toMatchObject({
        params: { type: "$click" },
        timeout_ms: 10_000,
        include_all_branches: false,
      });
    }),
  );

  it.effect("retries a query after a transient upstream failure", () =>
    Effect.gen(function* () {
      const sent: Array<HttpClientRequest.HttpClientRequest> = [];
      const layer = withHexclave(sent, (attempt) =>
        attempt === 1
          ? jsonResponse(503, { error: "Unavailable" })
          : jsonResponse(200, { result: [], query_id: "query-2" }),
      );

      const fiber = yield* run(
        Effect.flatMap(Hexclave, (hexclave) =>
          hexclave.query({ sql: "SELECT 1", row: EventCount }),
        ),
        layer,
      ).pipe(Effect.fork);
      yield* TestClock.adjust("5 seconds");
      const result = yield* Fiber.join(fiber);

      expect(result).toStrictEqual({ rows: [], queryId: "query-2" });
      expect(sent).toHaveLength(2);
    }),
  );

  it.effect("rejects rows that do not match the requested schema", () =>
    Effect.gen(function* () {
      const layer = withHexclave([], () =>
        jsonResponse(200, { result: [{ event_type: "$click" }], query_id: "query-3" }),
      );

      const exit = yield* run(
        Effect.flatMap(Hexclave, (hexclave) =>
          hexclave.query({ sql: "SELECT event_type FROM events", row: EventCount }),
        ),
        layer,
      ).pipe(Effect.exit);

      expect(exit).toStrictEqual(
        Exit.fail(
          new HexclaveError({
            operation: "query",
            reason: "InvalidResponse",
            retryable: false,
            status: 200,
            message: "Hexclave query returned a response that could not be read",
          }),
        ),
      );
    }),
  );

  it.effect("sends a token exchange once even when Hexclave is failing", () =>
    Effect.gen(function* () {
      const sent: Array<HttpClientRequest.HttpClientRequest> = [];
      const layer = withHexclave(sent, () => jsonResponse(503, { error: "Unavailable" }));

      const exit = yield* run(
        Effect.flatMap(Hexclave, (hexclave) =>
          hexclave.exchangeBetterAuthToken(Redacted.make("better-auth-jwt")),
        ),
        layer,
      ).pipe(Effect.exit);

      expect(exit).toStrictEqual(
        Exit.fail(
          new HexclaveError({
            operation: "exchangeToken",
            reason: "Upstream",
            retryable: true,
            status: 503,
            message: "Hexclave exchangeToken failed with status 503",
          }),
        ),
      );
      expect(sent).toHaveLength(1);
    }),
  );

  it.effect("does not retry a query Hexclave refuses to authorize", () =>
    Effect.gen(function* () {
      const sent: Array<HttpClientRequest.HttpClientRequest> = [];
      const layer = withHexclave(sent, () => jsonResponse(401, { error: "Invalid key" }));

      const exit = yield* run(
        Effect.flatMap(Hexclave, (hexclave) =>
          hexclave.query({ sql: "SELECT 1", row: EventCount }),
        ),
        layer,
      ).pipe(Effect.exit);

      expect(exit).toStrictEqual(
        Exit.fail(
          new HexclaveError({
            operation: "query",
            reason: "Unauthorized",
            retryable: false,
            status: 401,
            message: "Hexclave refused the credentials for query",
          }),
        ),
      );
      expect(sent).toHaveLength(1);
    }),
  );

  it.effect("gives up on an unreachable Hexclave after two query retries", () =>
    Effect.gen(function* () {
      const sent: Array<HttpClientRequest.HttpClientRequest> = [];
      const layer = hexclaveLayer(
        HttpClient.make((request) => {
          sent.push(request);

          return Effect.fail(new HttpClientError.RequestError({ request, reason: "Transport" }));
        }),
      );

      const fiber = yield* run(
        Effect.flatMap(Hexclave, (hexclave) =>
          hexclave.query({ sql: "SELECT 1", row: EventCount }),
        ),
        layer,
      ).pipe(Effect.exit, Effect.fork);
      yield* TestClock.adjust("10 seconds");
      const exit = yield* Fiber.join(fiber);

      expect(exit).toStrictEqual(
        Exit.fail(
          new HexclaveError({
            operation: "query",
            reason: "Network",
            retryable: true,
            message: "Hexclave query did not complete",
          }),
        ),
      );
      expect(sent).toHaveLength(3);
    }),
  );

  it.effect("times out a token exchange that never answers", () =>
    Effect.gen(function* () {
      const layer = hexclaveLayer(HttpClient.make(() => Effect.never));

      const fiber = yield* run(
        Effect.flatMap(Hexclave, (hexclave) =>
          hexclave.exchangeBetterAuthToken(Redacted.make("better-auth-jwt")),
        ),
        layer,
      ).pipe(Effect.exit, Effect.fork);
      yield* TestClock.adjust("11 seconds");
      const exit = yield* Fiber.join(fiber);

      expect(exit).toStrictEqual(
        Exit.fail(
          new HexclaveError({
            operation: "exchangeToken",
            reason: "Timeout",
            retryable: true,
            message: "Hexclave exchangeToken timed out",
          }),
        ),
      );
    }),
  );

  it.effect("keeps the secret server key out of trace spans", () =>
    Effect.gen(function* () {
      const layer = withHexclave([], () => jsonResponse(200, { result: [], query_id: "query-4" }));

      const { spans } = yield* withRecordedSpans(
        run(
          Effect.flatMap(Hexclave, (hexclave) =>
            hexclave.query({ sql: "SELECT 1", row: EventCount }),
          ),
          layer,
        ),
      );
      const attributes = spans.flatMap((span) => [...span.attributes]);

      expect(attributes).toContainEqual([
        "http.request.header.x-hexclave-secret-server-key",
        "<redacted>",
      ]);
      expect(attributes.some(([, value]) => String(value).includes("ssk_test"))).toBe(false);
    }),
  );

  it.effect("fails construction without the server credentials", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        Effect.provide(
          Hexclave,
          withHexclave([], () => jsonResponse(200, {})),
        ).pipe(Effect.withConfigProvider(ConfigProvider.fromMap(new Map()))),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new HexclaveConfigurationError({ message: "The Hexclave configuration is unavailable" }),
        ),
      );
    }),
  );
});
