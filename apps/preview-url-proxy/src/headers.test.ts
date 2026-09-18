import { Headers } from "@effect/platform";
import { describe, expect, it } from "vitest";
import { sessionCookieHeader } from "#cookies";
import { AUTHORIZATION, PUBLIC_URL } from "#fixtures";
import { responseHeaders, upstreamHeaders } from "#headers";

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
      headers: Headers.fromInput({
        cookie:
          "app=one; __Secure-reintersect.session_token=production; reintersect-staging.session_data=cache; reintersect-localdev.session_token=local; customer.session_token=customer",
        authorization: "Bearer app-token",
        "X-Reintersect-Preview-Port": "22",
        "X-Reintersect-Preview-Secret": "bad",
        "x-forwarded-proto": "http",
        "x-forwarded-host": "evil.test",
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
    expect(headers["x-nominated"]).toBeUndefined();
    expect(headers.host).toBe("sandbox-one.vercel.run");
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
      expect(result.vary).toBe("Cookie, Origin");
    },
  );
});
