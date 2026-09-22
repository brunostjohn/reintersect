import { expect, it, vi } from "vitest";
import { AUTHORIZATION, call, makeHandler, PUBLIC_URL } from "#fixtures";

it("streams an upload through the authorized destination without changing its path or app auth", async () => {
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(AUTHORIZATION))
    .mockResolvedValueOnce(new Response("app-response"));
  const handler = makeHandler(transport);
  const request = new Request(`${PUBLIC_URL}/api/deep?x=1`, {
    method: "POST",
    body: "upload",
    headers: {
      cookie:
        "__Secure-reintersect.session_token=session; reintersect-staging.session_token=staging; reintersect-localdev.session_token=local; customer.session_token=customer; app=one",
      authorization: "Bearer app",
    },
  });

  try {
    const result = await call(handler, request);

    expect(await result.text()).toBe("app-response");
    const [controlUrl, control] = transport.mock.calls[0];
    expect(String(controlUrl)).toBe("https://api.reintersect.com/internal/previews/authorize");
    expect(new Headers(control?.headers).get("cookie")).toBe(
      "__Secure-reintersect.session_token=session",
    );
    expect(new Headers(control?.headers).get("authorization")).toBe("Bearer control-secret");
    const [targetUrl, target] = transport.mock.calls[1];
    expect(String(targetUrl)).toBe("https://sandbox-one.vercel.run/api/deep?x=1");
    expect(target?.method).toBe("POST");
    expect(target?.redirect).toBe("manual");
    expect(await new Response(target?.body).text()).toBe("upload");
    expect(new Headers(target?.headers).get("authorization")).toBe("Bearer app");
    expect(new Headers(target?.headers).get("cookie")).toBe(
      "reintersect-localdev.session_token=local; customer.session_token=customer; app=one",
    );
  } finally {
    await handler.dispose();
  }
});

it("returns every app cookie to the browser while withholding platform cookies", async () => {
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(AUTHORIZATION))
    .mockResolvedValueOnce(
      new Response("ok", {
        headers: [
          ["set-cookie", "app=one; Path=/"],
          ["set-cookie", "reintersect.session_token=bad"],
          ["set-cookie", "reintersect-staging.session_data=bad"],
          ["set-cookie", "reintersect-localdev.session_token=local"],
          ["set-cookie", "customer.session_token=customer"],
          ["set-cookie", "second=two; HttpOnly"],
        ],
      }),
    );
  const handler = makeHandler(transport);

  try {
    const result = await call(handler, new Request(PUBLIC_URL));

    expect(result.headers.getSetCookie()).toEqual([
      "app=one; Path=/",
      "reintersect-localdev.session_token=local",
      "customer.session_token=customer",
      "second=two; HttpOnly",
    ]);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
  } finally {
    await handler.dispose();
  }
});

it("passes the gateway's waiting_for_server 503 through with the JSON body and no-store", async () => {
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(AUTHORIZATION))
    .mockResolvedValueOnce(
      new Response('{"error":"waiting_for_server"}', {
        status: 503,
        headers: {
          "content-type": "application/json",
          "cache-control": "private, no-store",
          "retry-after": "2",
        },
      }),
    );
  const handler = makeHandler(transport);

  try {
    const result = await call(handler, new Request(PUBLIC_URL));

    expect(result.status).toBe(503);
    expect(await result.json()).toEqual({ error: "waiting_for_server" });
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(result.headers.get("retry-after")).toBe("2");
  } finally {
    await handler.dispose();
  }
});

it("redirects only document navigations and preserves their deep link", async () => {
  const transport = vi
    .fn<typeof fetch>()
    .mockImplementation(() => Promise.resolve(Response.json({ status: "login" })));
  const handler = makeHandler(transport);
  const request = new Request(`${PUBLIC_URL}/nested?x=1`, {
    headers: { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" },
  });

  try {
    const result = await call(handler, request);

    expect(result.status).toBe(303);
    expect(new URL(result.headers.get("location") ?? "").searchParams.get("preview")).toBe(
      request.url,
    );

    const api = await call(handler, new Request(PUBLIC_URL));

    expect(api.status).toBe(401);
    expect(api.headers.get("location")).toBeNull();
  } finally {
    await handler.dispose();
  }
});

it("permits credentialless valid preflight but never forwards it to the app", async () => {
  const origin = "https://3001-work-example-ghijkl.previews.reintersect.com";
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json({ status: "preflight", allowedOrigin: origin }));
  const handler = makeHandler(transport);
  const request = new Request(PUBLIC_URL, {
    method: "OPTIONS",
    headers: {
      origin,
      "access-control-request-method": "POST",
      "access-control-request-headers": "content-type, authorization",
    },
  });

  try {
    const result = await call(handler, request);

    expect(result.status).toBe(204);
    expect(result.headers.get("access-control-allow-origin")).toBe(origin);
    expect(result.headers.get("access-control-allow-credentials")).toBe("true");
    expect(result.headers.get("access-control-allow-headers")).toBe("content-type, authorization");
    expect(result.headers.get("access-control-max-age")).toBe("60");
    expect(transport).toHaveBeenCalledTimes(1);
    expect(new Headers(transport.mock.calls[0][1]?.headers).get("cookie")).toBeNull();
    const control = await new Response(transport.mock.calls[0][1]?.body).text();
    expect(JSON.parse(control).purpose).toBe("preflight");
  } finally {
    await handler.dispose();
  }
});

it("denies unrelated origins, malformed control targets and nested wildcard hosts", async () => {
  const transport = vi
    .fn<typeof fetch>()
    .mockImplementation(() => Promise.resolve(Response.json(AUTHORIZATION)));
  const handler = makeHandler(transport);

  try {
    const result = await call(
      handler,
      new Request(PUBLIC_URL, { headers: { origin: "https://evil.example" } }),
    );

    expect(result.status).toBe(403);
    expect(transport).toHaveBeenCalledTimes(1);

    const nested = await call(handler, new Request("https://nested.bad.previews.reintersect.com"));

    expect(nested.status).toBe(404);
    expect(transport).toHaveBeenCalledTimes(1);

    transport.mockResolvedValueOnce(
      Response.json({
        ...AUTHORIZATION,
        target: { ...AUTHORIZATION.target, origin: "https://evil.example" },
      }),
    );
    const invalid = await call(handler, new Request(PUBLIC_URL));

    expect(invalid.status).toBe(502);
    expect(transport).toHaveBeenCalledTimes(2);
  } finally {
    await handler.dispose();
  }
});

it("serves the release contract without contacting the control service", async () => {
  const transport = vi.fn<typeof fetch>();
  const handler = makeHandler(transport);

  try {
    const result = await call(handler, new Request(`${PUBLIC_URL}/__reintersect/preview-health`));

    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({
      releaseSha: "development",
      contractVersion: 1,
    });
    expect(transport).not.toHaveBeenCalled();
  } finally {
    await handler.dispose();
  }
});
