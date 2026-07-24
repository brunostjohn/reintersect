import { HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { CorsMiddleware, isPublicApiPath } from "@/cors";

const TestRoutes = HttpLayerRouter.add("*", "*", Effect.succeed(HttpServerResponse.empty())).pipe(
  Layer.provide(CorsMiddleware),
);

const runRequest = Effect.fn("cors.testRequest")(function* (request: Request) {
  return yield* Effect.acquireUseRelease(
    Effect.sync(() => HttpLayerRouter.toWebHandler(TestRoutes, { disableLogger: true })),
    ({ handler }) => Effect.promise(() => handler(request)),
    ({ dispose }) => Effect.promise(dispose),
  );
});

describe("CORS middleware", () => {
  it("classifies only the exact public API namespace", () => {
    expect(isPublicApiPath("/v0/replies")).toBe(true);
    expect(isPublicApiPath("/v0?health=true")).toBe(true);
    expect(isPublicApiPath("/v00/replies")).toBe(false);
    expect(isPublicApiPath("/auth/v0/replies")).toBe(false);
  });

  it.effect("serves public preflight responses with the public policy", () =>
    Effect.gen(function* () {
      const response = yield* runRequest(
        new Request("http://localhost/v0/replies", {
          headers: {
            "access-control-request-headers": "authorization, content-type",
            "access-control-request-method": "PATCH",
            origin: "https://customer.example",
          },
          method: "OPTIONS",
        }),
      );

      expect(response.status).toBe(204);
      expect(response.headers.get("access-control-allow-origin")).toBe("*");
      expect(response.headers.get("access-control-allow-credentials")).toBeNull();
      expect(response.headers.get("access-control-allow-methods")).toBe(
        "GET, POST, PATCH, OPTIONS",
      );
      expect(response.headers.get("access-control-allow-headers")).toBe(
        "authorization,content-type",
      );
      expect(response.headers.get("access-control-max-age")).toBe("7200");
    }),
  );

  it.effect("serves internal preflight responses with the internal policy", () =>
    Effect.gen(function* () {
      const response = yield* runRequest(
        new Request("http://localhost/auth/api-key/create", {
          headers: {
            "access-control-request-headers": "content-type, x-client-version",
            "access-control-request-method": "POST",
            origin: "http://localhost:5173",
          },
          method: "OPTIONS",
        }),
      );

      expect(response.status).toBe(204);
      expect(response.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
      expect(response.headers.get("access-control-allow-credentials")).toBe("true");
      expect(response.headers.get("access-control-allow-methods")).toBe(
        "GET, POST, PUT, PATCH, DELETE, OPTIONS, SUBSCRIBE, CALL",
      );
      expect(response.headers.get("access-control-allow-headers")).toBe(
        "content-type, x-client-version",
      );
      expect(response.headers.get("access-control-max-age")).toBe("7200");
    }),
  );

  it.effect("allows only the exact Portless dashboard origin", () =>
    Effect.gen(function* () {
      const allowedResponse = yield* runRequest(
        new Request("http://localhost/auth/get-session", {
          headers: {
            "access-control-request-headers": "content-type, x-client-version",
            "access-control-request-method": "GET",
            origin: "https://dashboard.reintersect.localhost:1355",
          },
          method: "OPTIONS",
        }),
      );
      const lookalikeResponse = yield* runRequest(
        new Request("http://localhost/auth/get-session", {
          headers: {
            "access-control-request-method": "GET",
            origin: "https://dashboard.reintersect.localhost.attacker.example",
          },
          method: "OPTIONS",
        }),
      );
      const unapprovedPortResponse = yield* runRequest(
        new Request("http://localhost/auth/get-session", {
          headers: {
            "access-control-request-method": "GET",
            origin: "https://dashboard.reintersect.localhost:4433",
          },
          method: "OPTIONS",
        }),
      );
      const defaultHttpsPortResponse = yield* runRequest(
        new Request("http://localhost/auth/get-session", {
          headers: {
            "access-control-request-method": "GET",
            origin: "https://dashboard.reintersect.localhost",
          },
          method: "OPTIONS",
        }),
      );

      expect(allowedResponse.headers.get("access-control-allow-origin")).toBe(
        "https://dashboard.reintersect.localhost:1355",
      );
      expect(allowedResponse.headers.get("access-control-allow-credentials")).toBe("true");
      expect(allowedResponse.headers.get("access-control-allow-methods")).toBe(
        "GET, POST, PUT, PATCH, DELETE, OPTIONS, SUBSCRIBE, CALL",
      );
      expect(allowedResponse.headers.get("access-control-allow-headers")).toBe(
        "content-type, x-client-version",
      );
      expect(lookalikeResponse.headers.get("access-control-allow-origin")).toBeNull();
      expect(unapprovedPortResponse.headers.get("access-control-allow-origin")).toBeNull();
      expect(defaultHttpsPortResponse.headers.get("access-control-allow-origin")).toBeNull();
    }),
  );
});
