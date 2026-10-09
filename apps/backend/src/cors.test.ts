import { HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { afterEach, beforeEach, describe, expect, it, vi } from "@effect/vitest";
import { CurrentProduct } from "@reintersect/effect/product";
import { Effect, FiberRef, Layer } from "effect";
import {
  allowedOrigin,
  CorsMiddleware,
  isMcpAuthPath,
  isMcpPath,
  isPublicApiPath,
  isPublicRecapPath,
} from "#cors";

const TestRoutes = HttpLayerRouter.add(
  "*",
  "*",
  FiberRef.get(CurrentProduct).pipe(
    Effect.map((product) => HttpServerResponse.empty({ headers: { "test-product": product } })),
  ),
).pipe(Layer.provide(CorsMiddleware));

beforeEach(() => vi.stubEnv("STACK_DASHBOARD_URL", "http://localhost:5173"));
afterEach(() => vi.unstubAllEnvs());

const RECAP_PATH = "/call-recap/rcp4k2m9x7shared";

const PUBLIC_LINK_PATH = "/public-links/lnk4k2m9x7shared";

const runRequest = Effect.fn("cors.testRequest")(function* (request: Request) {
  return yield* Effect.acquireUseRelease(
    Effect.sync(() => HttpLayerRouter.toWebHandler(TestRoutes, { disableLogger: true })),
    ({ handler }) => Effect.promise(() => handler(request)),
    ({ dispose }) => Effect.promise(dispose),
  );
});

describe("CORS middleware", () => {
  it.effect("rejects preview requests before internal reads, writes and WebSocket upgrades", () =>
    Effect.gen(function* () {
      const responses = yield* Effect.forEach(
        [
          { path: "/auth/get-session", method: "GET" },
          { path: "/rpc", method: "POST" },
          { path: "/wsrpc/activity", method: "GET" },
        ],
        ({ path, method }) =>
          runRequest(
            new Request(`https://api.reintersect.com${path}`, {
              method,
              headers: {
                origin: "https://3000-app-team-abc123.previews.reintersect.com",
                cookie: "better-auth.session_token=test",
              },
            }),
          ),
      );

      for (const response of responses) {
        expect(response.status).toBe(403);
        expect(response.headers.get("access-control-allow-origin")).toBeNull();
        expect(response.headers.get("test-product")).toBeNull();
      }
    }),
  );

  it.effect("allows only the configured sandbox dashboard preview in development", () =>
    Effect.gen(function* () {
      const dashboard = "https://3000-app-team-abc123.previews.reintersect.com";
      vi.stubEnv("STACK_DASHBOARD_URL", dashboard);

      const response = yield* runRequest(
        new Request("http://localhost/auth/waitlist/add", {
          method: "POST",
          headers: { origin: dashboard },
        }),
      );

      expect(response.status).toBe(204);
      expect(response.headers.get("access-control-allow-origin")).toBe(dashboard);
      expect(response.headers.get("access-control-allow-credentials")).toBe("true");
      expect(response.headers.get("test-product")).toBe("unknown");
    }),
  );

  it.effect("blocks local and staging previews while retaining token-based public API CORS", () =>
    Effect.gen(function* () {
      const responses = yield* Effect.forEach(
        [
          "https://3000-app-team-abc123.staging.previews.corp.reintersect.com",
          "https://3000-app-team-abc123.previews.feature-a1b2c3.reintersect.local:1355",
        ],
        (origin) =>
          runRequest(
            new Request("https://api.reintersect.com/rpc", { method: "POST", headers: { origin } }),
          ),
      );
      const publicResponse = yield* runRequest(
        new Request("https://api.reintersect.com/v0/posts", {
          headers: { origin: "https://3000-app-team-abc123.previews.reintersect.com" },
        }),
      );

      expect(responses.map(({ status }) => status)).toStrictEqual([403, 403]);
      expect(publicResponse.status).toBe(204);
      expect(publicResponse.headers.get("access-control-allow-origin")).toBe("*");
      expect(publicResponse.headers.get("access-control-allow-credentials")).toBeNull();
    }),
  );

  it.effect("resolves products per request and gives MCP server attribution precedence", () =>
    Effect.gen(function* () {
      const products = yield* Effect.forEach(
        [
          { path: "/v0/posts", product: "sdk", expected: "sdk" },
          { path: "/auth/get-session", product: "pwa", expected: "pwa" },
          { path: "/v0/posts", product: "mcp", expected: "unknown" },
          { path: "/mcp", product: "web", expected: "mcp" },
          { path: "/auth/mcp/token", product: "sdk", expected: "mcp" },
        ],
        ({ path, product, expected }) =>
          runRequest(
            new Request(`http://localhost${path}`, {
              headers: { "x-reintersect-product": product },
            }),
          ).pipe(
            Effect.map((response) => ({ actual: response.headers.get("test-product"), expected })),
          ),
        { concurrency: "unbounded" },
      );
      for (const { actual, expected } of products) expect(actual).toBe(expected);
    }),
  );

  it("shares the internal allowlist with WebSocket origin checks", () => {
    expect(allowedOrigin("http://localhost:5173")).toBe(true);
    expect(allowedOrigin("http://localhost:5174")).toBe(false);
    expect(allowedOrigin("https://attacker.example")).toBe(false);
    expect(allowedOrigin("https://3000-app-team-abc123.previews.reintersect.com")).toBe(false);
    expect(allowedOrigin("null")).toBe(false);
  });

  it("keeps the share app off the internal allowlist", () => {
    const shared = "https://shared.feature-a1b2c3.reintersect.local:1355";
    vi.stubEnv("STACK_SHARED_URL", shared);

    expect(allowedOrigin(shared)).toBe(false);
    expect(allowedOrigin("https://shared.reintersect.com")).toBe(false);
  });

  it("classifies only the public recap and public link namespaces", () => {
    expect(isPublicRecapPath("/call-recap/rcp4k2m9x7shared")).toBe(true);
    expect(isPublicRecapPath("/call-recap/rcp4k2m9x7shared/events")).toBe(true);
    expect(isPublicRecapPath("/call-recap/rcp4k2m9x7shared/open")).toBe(true);
    expect(isPublicRecapPath("/call-recap")).toBe(false);
    expect(isPublicRecapPath("/call-recaps/rcp4k2m9x7shared")).toBe(false);
    expect(isPublicRecapPath("/calls/call-recap/rcp4k2m9x7shared")).toBe(false);
    expect(isPublicRecapPath("/public-links/lnk4k2m9x7shared")).toBe(true);
    expect(isPublicRecapPath("/public-links/lnk4k2m9x7shared/files/file1?w=320")).toBe(true);
    expect(isPublicRecapPath("/public-links/lnk4k2m9x7shared/open")).toBe(true);
    expect(isPublicRecapPath("/public-links")).toBe(false);
    expect(isPublicRecapPath("/workspace/public-links/lnk4k2m9x7shared")).toBe(false);
  });

  it("classifies only the exact public API namespace", () => {
    expect(isPublicApiPath("/v0/replies")).toBe(true);
    expect(isPublicApiPath("/v0?health=true")).toBe(true);
    expect(isPublicApiPath("/v00/replies")).toBe(false);
    expect(isPublicApiPath("/auth/v0/replies")).toBe(false);
  });

  it("classifies the MCP endpoint and OAuth well-known namespaces", () => {
    expect(isMcpPath("/mcp")).toBe(true);
    expect(isMcpPath("/mcp?session=1")).toBe(true);
    expect(isMcpPath("/mcpx")).toBe(false);
    expect(isMcpPath("/.well-known/oauth-protected-resource/mcp")).toBe(true);
    expect(isMcpPath("/.well-known/oauth-authorization-server")).toBe(true);
    expect(isMcpPath("/.well-known/other")).toBe(false);
  });

  it("classifies the browser-reachable MCP auth endpoints", () => {
    expect(isMcpAuthPath("/auth/mcp/register")).toBe(true);
    expect(isMcpAuthPath("/auth/mcp/token")).toBe(true);
    expect(isMcpAuthPath("/auth/mcp/jwks")).toBe(true);
    expect(isMcpAuthPath("/auth/mcp/userinfo?scope=openid")).toBe(true);
    expect(isMcpAuthPath("/auth/mcp/authorize")).toBe(false);
    expect(isMcpAuthPath("/auth/mcp")).toBe(false);
    expect(isMcpAuthPath("/auth/mcp/registered")).toBe(false);
  });

  it.effect("serves MCP auth preflight responses without credentials", () =>
    Effect.gen(function* () {
      const response = yield* runRequest(
        new Request("http://localhost/auth/mcp/register", {
          headers: {
            "access-control-request-headers": "authorization, content-type",
            "access-control-request-method": "POST",
            origin: "https://claude.ai",
          },
          method: "OPTIONS",
        }),
      );

      expect(response.status).toBe(204);
      expect(response.headers.get("access-control-allow-origin")).toBe("*");
      expect(response.headers.get("access-control-allow-credentials")).toBeNull();
      expect(response.headers.get("access-control-allow-methods")).toBe("GET, POST, OPTIONS");
      expect(response.headers.get("access-control-allow-headers")).toBe(
        "x-reintersect-product,authorization,content-type,mcp-session-id",
      );
      expect(response.headers.get("access-control-max-age")).toBe("7200");
    }),
  );

  it.effect("keeps the dashboard-driven auth endpoints on the internal policy", () =>
    Effect.gen(function* () {
      const foreignAuthorizeResponse = yield* runRequest(
        new Request("http://localhost/auth/mcp/authorize", {
          headers: {
            "access-control-request-method": "GET",
            origin: "https://claude.ai",
          },
          method: "OPTIONS",
        }),
      );
      const sessionResponse = yield* runRequest(
        new Request("http://localhost/auth/get-session", {
          headers: {
            "access-control-request-method": "GET",
            origin: "http://localhost:5173",
          },
          method: "OPTIONS",
        }),
      );

      expect(foreignAuthorizeResponse.headers.get("access-control-allow-origin")).toBeNull();
      expect(sessionResponse.headers.get("access-control-allow-origin")).toBe(
        "http://localhost:5173",
      );
      expect(sessionResponse.headers.get("access-control-allow-credentials")).toBe("true");
    }),
  );

  it.effect("serves MCP preflight responses with the open MCP policy", () =>
    Effect.gen(function* () {
      const response = yield* runRequest(
        new Request("http://localhost/mcp", {
          headers: {
            "access-control-request-headers": "authorization, content-type, mcp-protocol-version",
            "access-control-request-method": "POST",
            origin: "https://claude.ai",
          },
          method: "OPTIONS",
        }),
      );

      expect(response.status).toBe(204);
      expect(response.headers.get("access-control-allow-origin")).toBe("*");
      expect(response.headers.get("access-control-allow-credentials")).toBeNull();
      expect(response.headers.get("access-control-allow-methods")).toBe(
        "GET, POST, DELETE, OPTIONS",
      );
      expect(response.headers.get("access-control-allow-headers")).toBe(
        "x-reintersect-product,authorization,content-type,mcp-protocol-version,mcp-session-id,mcp-method,last-event-id,x-anthropic-client",
      );
      expect(response.headers.get("access-control-expose-headers")).toBe(
        "WWW-Authenticate,mcp-session-id",
      );
    }),
  );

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
        "x-reintersect-product,authorization,content-type",
      );
      expect(response.headers.get("access-control-max-age")).toBe("7200");
    }),
  );

  it.effect("answers any recap origin with a wildcard and never with credentials", () =>
    Effect.gen(function* () {
      const responses = yield* Effect.forEach(
        [
          { path: RECAP_PATH, method: "GET", origin: "https://shared.reintersect.com" },
          { path: `${RECAP_PATH}/open`, method: "POST", origin: "https://shared.reintersect.com" },
          {
            path: `${RECAP_PATH}/events`,
            method: "GET",
            origin: "https://dev.shared-internal.corp.reintersect.com",
          },
          {
            path: RECAP_PATH,
            method: "GET",
            origin: "https://shared-git-feature-reintersect.vercel.app",
          },
          { path: PUBLIC_LINK_PATH, method: "GET", origin: "https://shared.reintersect.com" },
          {
            path: `${PUBLIC_LINK_PATH}/open`,
            method: "POST",
            origin: "https://shared.reintersect.com",
          },
        ],
        ({ path, method, origin }) =>
          runRequest(
            new Request(`https://api.reintersect.com${path}`, { method, headers: { origin } }),
          ),
      );

      for (const response of responses) {
        expect(response.status).toBe(204);
        expect(response.headers.get("access-control-allow-origin")).toBe("*");
        expect(response.headers.get("access-control-allow-credentials")).toBeNull();
      }
    }),
  );

  it.effect("serves recap preflight responses with the recap policy", () =>
    Effect.gen(function* () {
      const response = yield* runRequest(
        new Request(`http://localhost${RECAP_PATH}/open`, {
          headers: {
            "access-control-request-headers": "content-type",
            "access-control-request-method": "POST",
            origin: "https://shared.reintersect.com",
          },
          method: "OPTIONS",
        }),
      );

      expect(response.status).toBe(204);
      expect(response.headers.get("access-control-allow-origin")).toBe("*");
      expect(response.headers.get("access-control-allow-credentials")).toBeNull();
      expect(response.headers.get("access-control-allow-methods")).toBe("GET, POST, OPTIONS");
      expect(response.headers.get("access-control-allow-headers")).toBe(
        "content-type,last-event-id",
      );
      expect(response.headers.get("access-control-max-age")).toBe("7200");
    }),
  );

  it.effect("lets the recap event stream reconnect from any origin", () =>
    Effect.gen(function* () {
      const stream = yield* runRequest(
        new Request(`https://api.reintersect.com${RECAP_PATH}/events`, {
          headers: {
            accept: "text/event-stream",
            "last-event-id": "3",
            origin: "https://shared.reintersect.com",
          },
        }),
      );
      const preflight = yield* runRequest(
        new Request(`https://api.reintersect.com${RECAP_PATH}/events`, {
          headers: {
            "access-control-request-headers": "last-event-id",
            "access-control-request-method": "GET",
            origin: "https://shared.reintersect.com",
          },
          method: "OPTIONS",
        }),
      );

      expect(stream.status).toBe(204);
      expect(stream.headers.get("access-control-allow-origin")).toBe("*");
      expect(stream.headers.get("access-control-allow-credentials")).toBeNull();
      expect(preflight.headers.get("access-control-allow-origin")).toBe("*");
      expect(preflight.headers.get("access-control-allow-headers")).toBe(
        "content-type,last-event-id",
      );
    }),
  );

  it.effect("allows a platform preview on recap paths but still blocks it elsewhere", () =>
    Effect.gen(function* () {
      const origin = "https://3000-app-team-abc123.previews.reintersect.com";
      const recap = yield* runRequest(
        new Request(`https://api.reintersect.com${RECAP_PATH}/events`, { headers: { origin } }),
      );
      const internal = yield* runRequest(
        new Request("https://api.reintersect.com/rpc", { method: "POST", headers: { origin } }),
      );

      expect(recap.status).toBe(204);
      expect(recap.headers.get("access-control-allow-origin")).toBe("*");
      expect(internal.status).toBe(403);
      expect(internal.headers.get("access-control-allow-origin")).toBeNull();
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
      const stackOrigin = "https://dashboard.feature-a1b2c3.reintersect.localhost:1355";
      vi.stubEnv("STACK_DASHBOARD_URL", stackOrigin);

      const allowedResponse = yield* runRequest(
        new Request("http://localhost/auth/get-session", {
          headers: {
            "access-control-request-headers": "content-type, x-client-version",
            "access-control-request-method": "GET",
            origin: stackOrigin,
          },
          method: "OPTIONS",
        }),
      );
      const lookalikeResponse = yield* runRequest(
        new Request("http://localhost/auth/get-session", {
          headers: {
            "access-control-request-method": "GET",
            origin: "https://dashboard.feature-a1b2c3.reintersect.localhost.attacker.example",
          },
          method: "OPTIONS",
        }),
      );
      const unapprovedPortResponse = yield* runRequest(
        new Request("http://localhost/auth/get-session", {
          headers: {
            "access-control-request-method": "GET",
            origin: "https://dashboard.feature-a1b2c3.reintersect.localhost:4433",
          },
          method: "OPTIONS",
        }),
      );
      const defaultHttpsPortResponse = yield* runRequest(
        new Request("http://localhost/auth/get-session", {
          headers: {
            "access-control-request-method": "GET",
            origin: "https://dashboard.other-d4e5f6.reintersect.localhost:1355",
          },
          method: "OPTIONS",
        }),
      );

      expect(allowedResponse.headers.get("access-control-allow-origin")).toBe(stackOrigin);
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
