import { Headers } from "@effect/platform";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { sessionCookieHeader } from "#cookies";
import { AUTHORIZATION, PUBLIC_URL } from "#fixtures";
import { responseHeaders, serverTiming, upstreamHeaders } from "#headers";

const cacheHeaders = (headers: Headers.Input) =>
  responseHeaders({
    status: 200,
    headers: Headers.fromInput(headers),
    publicUrl: new URL(PUBLIC_URL),
    target: AUTHORIZATION.target,
    redirectOrigins: [],
    allowedOrigin: null,
  });

describe("preview credential boundary", () => {
  it("sends only the existing platform session token to the control service", () => {
    expect(
      sessionCookieHeader(
        Headers.fromInput({
          cookie:
            "app=one; __Secure-reintersect-staging.session_token=staging; __Secure-reintersect.session_token=production; reintersect-localdev.session_token=local; customer.session_token=customer",
        }),
        "reintersect-staging",
      ),
    ).toBe("__Secure-reintersect-staging.session_token=staging");
  });

  it("preserves app auth while replacing spoofed gateway and forwarding headers", () => {
    const headers = upstreamHeaders({
      publicUrl: new URL(`${PUBLIC_URL}/nested?x=1`),
      target: AUTHORIZATION.target,
      viewer: Option.none(),
      authCookiePrefix: "reintersect",
      headers: Headers.fromInput({
        cookie:
          "app=one; __Secure-reintersect.session_token=production; reintersect-staging.session_data=cache; reintersect-localdev.session_token=local; customer.session_token=customer",
        authorization: "Bearer app-token",
        "X-Reintersect-Preview-Port": "22",
        "X-Reintersect-Preview-Secret": "bad",
        "x-forwarded-proto": "http",
        "x-forwarded-host": "evil.test",
        "X-Reintersect-Preview-Viewer": "spoofed",
        connection: "keep-alive, x-nominated",
        "x-nominated": "bad",
      }),
    });

    expect(headers.cookie).toBe(
      "app=one; reintersect-localdev.session_token=local; customer.session_token=customer",
    );
    expect(headers.authorization).toBe("Bearer app-token");
    expect(headers["x-reintersect-preview-port"]).toBe("3000");
    expect(headers["x-reintersect-preview-secret"]).toBe("gateway-secret");
    expect(headers["x-forwarded-proto"]).toBe("https");
    expect(headers["x-forwarded-host"]).toBeUndefined();
    expect(headers["x-reintersect-preview-viewer"]).toBeUndefined();
    expect(headers["x-nominated"]).toBeUndefined();
    expect(headers.host).toBe("sandbox-one.vercel.run");
  });

  it("withholds the configured local grant cookie from the app", () => {
    const headers = upstreamHeaders({
      publicUrl: new URL(PUBLIC_URL),
      target: AUTHORIZATION.target,
      viewer: Option.none(),
      authCookiePrefix: "reintersect-localdev",
      headers: Headers.fromInput({
        cookie:
          "app=one; __Host-reintersect-localdev.preview_grant=sealed; reintersect-localdev.session_token=local",
      }),
    });

    expect(headers.cookie).toBe("app=one; reintersect-localdev.session_token=local");
  });

  it("forwards the viewer key only when one is known", () => {
    const options = {
      publicUrl: new URL(PUBLIC_URL),
      target: AUTHORIZATION.target,
      authCookiePrefix: "reintersect",
      headers: Headers.fromInput({ "X-Reintersect-Preview-Viewer": "spoofed" }),
    };

    expect(
      upstreamHeaders({ ...options, viewer: Option.some("viewer-key") })[
        "x-reintersect-preview-viewer"
      ],
    ).toBe("viewer-key");
    expect(
      upstreamHeaders({ ...options, viewer: Option.none() })["x-reintersect-preview-viewer"],
    ).toBeUndefined();
  });

  it("blocks platform gateway leaks and rewrites loopback redirects", () => {
    const result = responseHeaders({
      status: 302,
      headers: Headers.fromInput({
        "clear-site-data": '"cookies"',
        "access-control-allow-origin": "*",
        "x-reintersect-preview-secret": "leak",
        location: "http://localhost:3000/deep?q=1#hash",
      }),
      publicUrl: new URL(PUBLIC_URL),
      target: AUTHORIZATION.target,
      redirectOrigins: [],
      allowedOrigin: null,
    });

    expect(result["clear-site-data"]).toBeUndefined();
    expect(result["access-control-allow-origin"]).toBeUndefined();
    expect(result["x-reintersect-preview-secret"]).toBeUndefined();
    expect(result.location).toBe(`${PUBLIC_URL}/deep?q=1#hash`);
  });

  it("preserves external redirects and exact credentialed CORS", () => {
    const result = responseHeaders({
      status: 302,
      headers: Headers.fromInput({ location: "https://example.com/docs" }),
      publicUrl: new URL(PUBLIC_URL),
      target: AUTHORIZATION.target,
      redirectOrigins: [],
      allowedOrigin: "https://3001-work-example-ghijkl.previews.reintersect.com",
    });

    expect(result.location).toBe("https://example.com/docs");
    expect(result["access-control-allow-origin"]).toBe(
      "https://3001-work-example-ghijkl.previews.reintersect.com",
    );
    expect(result["access-control-allow-credentials"]).toBe("true");
    expect(result["cache-control"]).toBe("private, no-store");
  });

  it("rewrites only registered sibling loopback ports with the matching protocol", () => {
    const sibling = "https://3001-work-example-ghijkl.previews.reintersect.com";
    const options = {
      status: 302,
      publicUrl: new URL(PUBLIC_URL),
      target: AUTHORIZATION.target,
      redirectOrigins: [{ port: 3001, protocol: "https" as const, origin: sibling }],
      allowedOrigin: null,
    };

    expect(
      responseHeaders({
        ...options,
        headers: Headers.fromInput({ location: "https://127.0.0.1:3001/login?next=%2Fapp#ready" }),
      }).location,
    ).toBe(`${sibling}/login?next=%2Fapp#ready`);
    expect(
      responseHeaders({
        ...options,
        headers: Headers.fromInput({ location: "http://127.0.0.1:3001/login" }),
      }).location,
    ).toBe("http://127.0.0.1:3001/login");
    expect(
      responseHeaders({
        ...options,
        headers: Headers.fromInput({ location: "https://localhost:3999/login" }),
      }).location,
    ).toBe("https://localhost:3999/login");
  });

  it.each([
    { headers: Headers.fromInput({ etag: '"v1"' }), expected: "private, no-cache" },
    {
      headers: Headers.fromInput({ etag: '"v1"', "cache-control": "no-store" }),
      expected: "private, no-store",
    },
    {
      headers: Headers.fromInput({ etag: '"v1"', "set-cookie": "app=session" }),
      expected: "private, no-store",
    },
    {
      headers: Headers.fromInput({ etag: '"v1"', "content-type": "text/event-stream" }),
      expected: "private, no-store",
    },
  ])(
    "requires validation before reusing an eligible response: $headers",
    ({ headers, expected }) => {
      const result = responseHeaders({
        status: 200,
        headers,
        publicUrl: new URL(PUBLIC_URL),
        target: AUTHORIZATION.target,
        redirectOrigins: [],
        allowedOrigin: null,
      });

      expect(result["cache-control"]).toBe(expected);
      expect(result.vary).toBe("Origin");
    },
  );

  it.each([
    {
      headers: { "cache-control": "public, max-age=31536000, immutable" },
      expected: "private, max-age=31536000, immutable",
    },
    {
      headers: { "cache-control": "max-age=31536000,immutable", etag: '"dep-v1"' },
      expected: "private, max-age=31536000, immutable",
    },
    {
      headers: { "cache-control": "public, max-age=31536000, Immutable" },
      expected: "private, max-age=31536000, immutable",
    },
    {
      headers: { "cache-control": "IMMUTABLE", "last-modified": "Mon, 14 Sep 2026 12:00:00 GMT" },
      expected: "private, max-age=31536000, immutable",
    },
    {
      headers: { "cache-control": "max-age=31536000, immutable", "set-cookie": "app=session" },
      expected: "private, no-store",
    },
    {
      headers: { "cache-control": "no-store, immutable", etag: '"dep-v1"' },
      expected: "private, no-store",
    },
    {
      headers: { "cache-control": "immutable", "content-type": "text/event-stream; charset=utf-8" },
      expected: "private, no-store",
    },
    {
      headers: { "cache-control": "max-age=60, notimmutable", etag: '"dep-v1"' },
      expected: "private, no-cache",
    },
    { headers: { "cache-control": "immutable-ish" }, expected: "private, no-store" },
    { headers: { etag: '"dep-v1"' }, expected: "private, no-cache" },
  ])("keeps only storable immutable responses cached: $headers", ({ headers, expected }) => {
    expect(cacheHeaders(headers)["cache-control"]).toBe(expected);
  });

  it("appends only Origin to the upstream Vary", () => {
    expect(cacheHeaders({}).vary).toBe("Origin");
    expect(cacheHeaders({ vary: "Accept-Encoding" }).vary).toBe("Accept-Encoding, Origin");
    expect(cacheHeaders({ etag: '"v1"', "cache-control": "immutable" }).vary).not.toContain(
      "Cookie",
    );
  });
});

describe("serverTiming", () => {
  it("appends worker entries after the app's own timings", () => {
    expect(
      serverTiming(Option.some("db;dur=12, app;desc=render"), [
        { name: "rei-auth", dur: 3.456, desc: "grant" },
        { name: "rei-upstream", dur: 40 },
      ]),
    ).toBe("db;dur=12, app;desc=render, rei-auth;dur=3.5;desc=grant, rei-upstream;dur=40");
  });

  it("formats worker entries alone and rounds to one decimal", () => {
    expect(
      serverTiming(Option.none(), [
        { name: "rei-auth", dur: 120.04, desc: "authorize" },
        { name: "rei-upstream", dur: 0.06 },
      ]),
    ).toBe("rei-auth;dur=120;desc=authorize, rei-upstream;dur=0.1");
  });

  it.each(["has space", 'quote"d', "semi;colon", "comma,list", ""])(
    "omits an unsafe description: %j",
    (desc) => {
      expect(serverTiming(Option.none(), [{ name: "rei-auth", dur: 1, desc }])).toBe(
        "rei-auth;dur=1",
      );
    },
  );
});
