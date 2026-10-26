import { HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { EmptyMultipartMiddleware } from "#emptyMultipart";

const TestRoutes = HttpLayerRouter.add(
  "*",
  "*",
  Effect.succeed(HttpServerResponse.empty({ status: 204 })),
).pipe(Layer.provide(EmptyMultipartMiddleware));

const runRequest = Effect.fn("emptyMultipart.testRequest")(function* (headers: HeadersInit) {
  return yield* Effect.acquireUseRelease(
    Effect.sync(() => HttpLayerRouter.toWebHandler(TestRoutes, { disableLogger: true })),
    ({ handler }) =>
      Effect.promise(() =>
        handler(
          new Request("https://api.reintersect.com/files/upload", { method: "POST", headers }),
        ),
      ),
    ({ dispose }) => Effect.promise(dispose),
  );
});

const PASSING_HEADERS: ReadonlyArray<Record<string, string>> = [
  { "content-type": "multipart/form-data; boundary=x", "content-length": "128" },
  { "content-type": "multipart/form-data; boundary=x", "transfer-encoding": "chunked" },
  { "content-type": "application/json", "content-length": "0" },
];

describe("empty multipart middleware", () => {
  it.effect("rejects a multipart upload whose body is empty", () =>
    Effect.gen(function* () {
      const response = yield* runRequest({
        "content-type": "multipart/form-data; boundary=----WebKitFormBoundaryEmpty",
        "content-length": "0",
      });

      expect(response.status).toBe(400);
      expect(yield* Effect.promise(() => response.json())).toEqual({
        _tag: "BadRequestError",
        message: "The upload body is empty.",
      });
    }),
  );

  it.effect.each(PASSING_HEADERS)("passes other requests through %j", (headers) =>
    Effect.gen(function* () {
      const response = yield* runRequest(headers);

      expect(response.status).toBe(204);
    }),
  );
});
