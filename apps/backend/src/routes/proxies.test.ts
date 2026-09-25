import { Headers, HttpClient, HttpClientResponse, HttpLayerRouter } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Array, Context, Effect, Option, Ref } from "effect";
import { vi } from "vitest";
import { SentryProxy } from "#routes/proxies";

vi.mock("@reintersect/effect/utils", () => ({ dev: false }));

const ENVELOPE = `${JSON.stringify({ dsn: "https://key@o4508829613686784.ingest.de.sentry.io/123" })}\n`;

const makeSentryClient = Effect.fn("test.makeSentryClient")(function* (status: number) {
  const acceptEncodings = yield* Ref.make<ReadonlyArray<Option.Option<string>>>(Array.empty());

  const upstream = HttpClient.make((request) =>
    Ref.update(acceptEncodings, Array.append(Headers.get(request.headers, "accept-encoding"))).pipe(
      Effect.as(
        HttpClientResponse.fromWeb(
          request,
          new Response("ok", {
            status,
            headers: {
              "content-encoding": "gzip",
              "content-length": "12",
              "access-control-allow-origin": "*",
              "x-sentry-rate-limits": "60:error",
            },
          }),
        ),
      ),
    ),
  );
  const { handler, dispose } = HttpLayerRouter.toWebHandler(HttpLayerRouter.addAll([SentryProxy]), {
    disableLogger: true,
  });

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return {
    acceptEncodings: Ref.get(acceptEncodings),
    send: Effect.promise(() =>
      handler(
        new Request("http://localhost/envelope", { method: "POST", body: ENVELOPE }),
        Context.make(HttpClient.HttpClient, upstream),
      ),
    ),
  };
});

describe("sentry proxy", () => {
  it.scoped(
    "returns the decoded body without upstream transport headers",
    Effect.fn(function* () {
      const client = yield* makeSentryClient(200);

      const response = yield* client.send;
      const body = yield* Effect.promise(() => response.text());

      expect(response.status).toBe(200);
      expect(body).toBe("ok");
      expect(response.headers.get("content-encoding")).toBeNull();
      expect(response.headers.get("content-length")).toBe(String(body.length));
      expect(response.headers.get("transfer-encoding")).toBeNull();
      expect(response.headers.get("access-control-allow-origin")).toBeNull();
      expect(response.headers.get("x-sentry-rate-limits")).toBe("60:error");
      expect(yield* client.acceptEncodings).toEqual([Option.some("identity")]);
    }),
  );

  it.scoped(
    "keeps the upstream status code",
    Effect.fn(function* () {
      const client = yield* makeSentryClient(429);

      const response = yield* client.send;

      expect(response.status).toBe(429);
      expect(yield* Effect.promise(() => response.text())).toBe("ok");
    }),
  );
});
