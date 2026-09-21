import { HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Equal, Exit, Schema, TestClock } from "effect";
import { ExternalReferenceRateLimited } from "#schema/externalReferences/index";
import { readLinearHttpResponse } from "./http";

const NOW = Date.parse("2026-09-19T12:00:00.000Z");
const RATE_LIMIT_BODY = {
  errors: [{ message: "private provider detail", extensions: { code: "RATELIMITED" } }],
};

interface ResponseOptions {
  readonly status?: number;
  readonly body?: unknown;
  readonly rawBody?: string;
  readonly headers?: Record<string, string>;
}

const readResponse = (options: ResponseOptions = {}) =>
  readLinearHttpResponse(
    HttpClientResponse.fromWeb(
      HttpClientRequest.post("https://api.linear.app/graphql"),
      new Response(options.rawBody ?? JSON.stringify(options.body ?? RATE_LIMIT_BODY), {
        status: options.status ?? 400,
        headers: { "content-type": "application/json", ...options.headers },
      }),
    ),
  );

describe("Linear HTTP rate limits", () => {
  it.effect("classifies HTTP 400 GraphQL and HTTP 429 limits with a safe fallback", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      yield* Effect.forEach([400, 429, 200], (status) =>
        Effect.gen(function* () {
          const exit = yield* readResponse({ status }).pipe(Effect.exit);

          expect(
            Equal.equals(
              exit,
              Exit.fail(
                new ExternalReferenceRateLimited({
                  message: "Linear is receiving too many requests. Try again shortly.",
                  retryAt: NOW + 30_000,
                }),
              ),
            ),
          ).toBe(true);
          expect(JSON.stringify(exit)).not.toContain("private provider detail");
        }),
      );
    }),
  );

  it.effect("uses the latest exhausted bucket without shortening longer endpoint windows", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const error = yield* readResponse({
        headers: {
          "X-RateLimit-Requests-Remaining": "0",
          "X-RateLimit-Requests-Reset": String(NOW + 60_000),
          "X-RateLimit-Endpoint-Requests-Remaining": "0",
          "X-RateLimit-Endpoint-Requests-Reset": String(NOW + 7_200_000),
          "X-RateLimit-Complexity-Remaining": "1",
          "X-RateLimit-Complexity-Reset": String(NOW + 10_800_000),
        },
      }).pipe(Effect.flip);

      expect(error._tag).toBe("ExternalReferenceRateLimited");
      if (error._tag === "ExternalReferenceRateLimited")
        expect(error.retryAt).toBe(NOW + 7_200_000);
    }),
  );

  it.effect("uses request, endpoint, and complexity reset headers when remaining is omitted", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      yield* Effect.forEach(["requests", "endpoint-requests", "complexity"], (bucket) =>
        readResponse({ headers: { [`x-ratelimit-${bucket}-reset`]: String(NOW + 90_000) } }).pipe(
          Effect.flip,
          Effect.tap((error) =>
            Effect.sync(() => {
              expect(error._tag).toBe("ExternalReferenceRateLimited");
              if (error._tag === "ExternalReferenceRateLimited")
                expect(error.retryAt).toBe(NOW + 90_000);
            }),
          ),
        ),
      );
    }),
  );

  it.effect("accepts Retry-After delta seconds and HTTP dates", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      yield* Effect.forEach(["120", new Date(NOW + 120_000).toUTCString()], (retryAfter) =>
        readResponse({ headers: { "retry-after": retryAfter } }).pipe(
          Effect.flip,
          Effect.tap((error) =>
            Effect.sync(() => {
              expect(error._tag).toBe("ExternalReferenceRateLimited");
              if (error._tag === "ExternalReferenceRateLimited")
                expect(error.retryAt).toBe(NOW + 120_000);
            }),
          ),
        ),
      );
    }),
  );

  it.effect("falls back for invalid, unsafe, and elapsed reset times", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      yield* Effect.forEach(["", "NaN", "Infinity", "-1", "1e100", String(NOW - 1)], (reset) =>
        readResponse({
          headers: { "x-ratelimit-requests-reset": reset, "retry-after": "invalid" },
        }).pipe(
          Effect.flip,
          Effect.tap((error) =>
            Effect.sync(() => {
              expect(error._tag).toBe("ExternalReferenceRateLimited");
              if (error._tag === "ExternalReferenceRateLimited")
                expect(error.retryAt).toBe(NOW + 30_000);
            }),
          ),
        ),
      );
    }),
  );

  it.effect("keeps HTTP authentication and authorization failures ahead of limits", () =>
    Effect.gen(function* () {
      const unauthorized = yield* readResponse({ status: 401 }).pipe(Effect.flip);
      const forbidden = yield* readResponse({ status: 403 }).pipe(Effect.flip);

      expect(unauthorized._tag).toBe("ExternalReferenceDisconnected");
      expect(forbidden._tag).toBe("ExternalReferenceNotFound");
    }),
  );

  it.effect("keeps GraphQL access failures ahead of limits and unrelated errors", () =>
    Effect.forEach([200, 400, 429], (status) =>
      Effect.gen(function* () {
        const forbidden = yield* readResponse({
          status,
          body: {
            errors: [...RATE_LIMIT_BODY.errors, { extensions: { type: "forbidden" } }],
          },
        }).pipe(Effect.flip);
        const unauthorized = yield* readResponse({
          status,
          body: {
            errors: [
              { message: "unrelated failure" },
              ...RATE_LIMIT_BODY.errors,
              { extensions: { type: "forbidden" } },
              { extensions: { type: "authentication error" } },
            ],
          },
        }).pipe(Effect.flip);

        expect(forbidden._tag).toBe("ExternalReferenceNotFound");
        expect(unauthorized._tag).toBe("ExternalReferenceDisconnected");
      }),
    ),
  );

  it.effect("does not mistake malformed bodies or non-limit errors for rate limits", () =>
    Effect.gen(function* () {
      yield* Effect.forEach(
        [
          { rawBody: "not JSON" },
          { body: { errors: [{ message: "unrelated failure" }] } },
          { status: 500 },
        ],
        (options) =>
          readResponse(options).pipe(
            Effect.flip,
            Effect.tap((error) =>
              Effect.sync(() => expect(error._tag).toBe("ExternalReferenceUnavailable")),
            ),
          ),
      );

      const rateLimit = yield* readResponse({ status: 429, rawBody: "not JSON" }).pipe(Effect.flip);

      expect(rateLimit._tag).toBe("ExternalReferenceRateLimited");
    }),
  );

  it.effect("leaves a successful response readable by the operation schema", () =>
    Effect.gen(function* () {
      const response = yield* readResponse({ status: 200, body: { data: { value: "success" } } });
      const body = yield* HttpClientResponse.schemaBodyJson(
        Schema.Struct({ data: Schema.Struct({ value: Schema.String }) }),
      )(response);

      expect(body.data.value).toBe("success");
    }),
  );
});
