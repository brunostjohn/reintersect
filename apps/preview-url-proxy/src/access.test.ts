import { PREVIEW_SECRET_HEADER, PREVIEW_VIEWER_HEADER } from "@reintersect/effect/previewUrls";
import { expect, it, type Mock, vi } from "vitest";
import {
  AUTHORIZATION,
  CONTROL_URL,
  call,
  executionContext,
  grantCookie,
  makeHandler,
  PUBLIC_URL,
  pendingResponse,
  sessionCookie,
  viewerKeyFor,
} from "#fixtures";

const SESSION = "session";
const NEAR_EXPIRY_MS = 5000;
const CROSS_ORIGIN = "https://3001-work-example-ghijkl.previews.reintersect.com";
const GRANT_SET_COOKIE =
  /^__Host-reintersect\.preview_grant=[A-Za-z0-9_-]+; Max-Age=28800; Path=\/; HttpOnly; Secure; SameSite=Lax$/u;

const controlCalls = (transport: Mock<typeof fetch>) =>
  transport.mock.calls.filter(([input]) => String(input) === CONTROL_URL);

const controlBody = async (transport: Mock<typeof fetch>) =>
  JSON.parse(await new Response(controlCalls(transport)[0][1]?.body).text());

const routed = (control: () => Promise<Response>) =>
  vi.fn<typeof fetch>((input) =>
    String(input) === CONTROL_URL ? control() : Promise.resolve(new Response("app")),
  );

const tamperedGrant = async () => {
  const grant = await grantCookie({ session: SESSION });
  const index = grant.indexOf("=") + 20;

  return `${grant.slice(0, index)}${grant[index] === "A" ? "B" : "A"}${grant.slice(index + 1)}`;
};

it("issues a grant after the first same-origin authorization and serves the next request from it", async () => {
  const transport = routed(() => Promise.resolve(Response.json(AUTHORIZATION)));
  const handler = makeHandler(transport);
  const cookie = `${sessionCookie(SESSION)}; app=one`;

  try {
    const first = await call(handler, new Request(PUBLIC_URL, { headers: { cookie } }));
    const [grant] = first.headers.getSetCookie();

    expect(await first.text()).toBe("app");
    expect(grant).toMatch(GRANT_SET_COOKIE);
    expect(first.headers.get("server-timing")).toMatch(
      /^rei-auth;dur=[\d.]+;desc=authorize, rei-upstream;dur=[\d.]+$/u,
    );
    expect(controlCalls(transport)).toHaveLength(1);
    expect(await controlBody(transport)).toEqual({
      hostname: new URL(PUBLIC_URL).hostname,
      origin: null,
      purpose: "request",
    });

    const second = await call(
      handler,
      new Request(`${PUBLIC_URL}/src/main.ts`, {
        headers: { cookie: `${cookie}; ${grant.split(";")[0]}` },
      }),
    );

    expect(await second.text()).toBe("app");
    expect(second.headers.get("server-timing")).toMatch(/;desc=grant, /u);
    expect(second.headers.getSetCookie()).toEqual([]);
    expect(controlCalls(transport)).toHaveLength(1);
  } finally {
    await handler.dispose();
  }
});

it("proxies a request carrying a valid grant without authorizing or forwarding platform cookies", async () => {
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response("asset", { headers: { "server-timing": "rei-app;dur=4" } }));
  const handler = makeHandler(transport);
  const grant = await grantCookie({ session: SESSION });

  try {
    const result = await call(
      handler,
      new Request(`${PUBLIC_URL}/src/app.ts?v=1`, {
        headers: { cookie: `app=one; ${sessionCookie(SESSION)}; ${grant}` },
      }),
    );
    const [targetUrl, target] = transport.mock.calls[0];
    const upstream = new Headers(target?.headers);

    expect(await result.text()).toBe("asset");
    expect(transport).toHaveBeenCalledOnce();
    expect(String(targetUrl)).toBe("https://sandbox-one.vercel.run/src/app.ts?v=1");
    expect(upstream.get(PREVIEW_SECRET_HEADER)).toBe("gateway-secret");
    expect(upstream.get(PREVIEW_VIEWER_HEADER)).toBe(await viewerKeyFor(SESSION));
    expect(upstream.get("cookie")).toBe("app=one");
    expect(result.headers.getSetCookie()).toEqual([]);
    expect(result.headers.get("access-control-allow-origin")).toBeNull();
    expect(result.headers.get("server-timing")).toMatch(
      /^rei-app;dur=4, rei-auth;dur=[\d.]+;desc=grant, rei-upstream;dur=[\d.]+$/u,
    );
  } finally {
    await handler.dispose();
  }
});

it.each([
  { name: "belongs to another session", grant: () => grantCookie({ session: "previous" }) },
  { name: "was tampered with", grant: tamperedGrant },
  { name: "has expired", grant: () => grantCookie({ session: SESSION, expiresIn: -1000 }) },
  {
    name: "was issued for another host",
    grant: () =>
      grantCookie({ session: SESSION, host: "3001-work-example-abcdef.previews.reintersect.com" }),
  },
])("authorizes again when the grant $name", async ({ grant }) => {
  const transport = routed(() => Promise.resolve(Response.json(AUTHORIZATION)));
  const handler = makeHandler(transport);

  try {
    const result = await call(
      handler,
      new Request(PUBLIC_URL, {
        headers: { cookie: `${sessionCookie(SESSION)}; ${await grant()}` },
      }),
    );

    expect(await result.text()).toBe("app");
    expect(controlCalls(transport)).toHaveLength(1);
    expect(result.headers.get("server-timing")).toMatch(/;desc=authorize, /u);
    expect(result.headers.getSetCookie()).toEqual([expect.stringMatching(GRANT_SET_COOKIE)]);
  } finally {
    await handler.dispose();
  }
});

it("sends a signed-out viewer with a leftover grant to login", async () => {
  const transport = routed(() => Promise.resolve(Response.json({ status: "login" })));
  const handler = makeHandler(transport);

  try {
    const result = await call(
      handler,
      new Request(PUBLIC_URL, {
        headers: {
          cookie: await grantCookie({ session: SESSION }),
          "sec-fetch-mode": "navigate",
          "sec-fetch-dest": "document",
        },
      }),
    );

    expect(result.status).toBe(303);
    expect(controlCalls(transport)).toHaveLength(1);
    expect(transport).toHaveBeenCalledOnce();
  } finally {
    await handler.dispose();
  }
});

it("never delays a near-expiry response on renewal and mints the next grant from its answer", async () => {
  const control = pendingResponse();
  const transport = routed(() => control.response);
  const handler = makeHandler(transport);
  const context = executionContext();
  const grant = await grantCookie({ session: SESSION, expiresIn: NEAR_EXPIRY_MS });
  const cookie = `${sessionCookie(SESSION)}; ${grant}`;

  try {
    const first = await call(handler, new Request(PUBLIC_URL, { headers: { cookie } }), context);

    expect(await first.text()).toBe("app");
    expect(first.headers.get("server-timing")).toMatch(/;desc=grant, /u);
    expect(first.headers.getSetCookie()).toEqual([]);
    expect(controlCalls(transport)).toHaveLength(1);
    expect(context.waitUntil).toHaveBeenCalledOnce();

    control.resolve(Response.json(AUTHORIZATION));
    await context.waitUntil.mock.calls[0][0];
    const second = await call(
      handler,
      new Request(`${PUBLIC_URL}/next.js`, { headers: { cookie } }),
    );

    expect(await second.text()).toBe("app");
    expect(second.headers.getSetCookie()).toEqual([expect.stringMatching(GRANT_SET_COOKIE)]);
    expect(controlCalls(transport)).toHaveLength(1);
  } finally {
    await handler.dispose();
  }
});

it.each([
  {
    name: "renewal is refused",
    control: () => Promise.resolve(Response.json({ status: "unavailable", reason: "forbidden" })),
  },
  { name: "the backend is down", control: () => Promise.reject(new TypeError("fetch failed")) },
])("keeps serving a near-expiry grant and asks again next time when $name", async ({ control }) => {
  const transport = routed(control);
  const handler = makeHandler(transport);
  const contexts = [executionContext(), executionContext()];
  const grant = await grantCookie({ session: SESSION, expiresIn: NEAR_EXPIRY_MS });
  const cookie = `${sessionCookie(SESSION)}; ${grant}`;

  try {
    const first = await call(
      handler,
      new Request(PUBLIC_URL, { headers: { cookie } }),
      contexts[0],
    );
    await contexts[0].waitUntil.mock.calls[0][0];
    const second = await call(
      handler,
      new Request(`${PUBLIC_URL}/next.js`, { headers: { cookie } }),
      contexts[1],
    );
    await contexts[1].waitUntil.mock.calls[0][0];

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(await first.text()).toBe("app");
    expect(first.headers.getSetCookie()).toEqual([]);
    expect(second.headers.getSetCookie()).toEqual([]);
    expect(controlCalls(transport)).toHaveLength(2);
  } finally {
    await handler.dispose();
  }
});

it("withholds a grant too large for a cookie and keeps authorizing", async () => {
  const redirectOrigins = Array.from({ length: 60 }, (_, index) => ({
    port: 4000 + index,
    protocol: "http" as const,
    origin: `https://${4000 + index}-work-example-abcdef.previews.reintersect.com`,
  }));
  const transport = routed(() =>
    Promise.resolve(Response.json({ ...AUTHORIZATION, redirectOrigins })),
  );
  const handler = makeHandler(transport);

  try {
    const result = await call(
      handler,
      new Request(PUBLIC_URL, { headers: { cookie: sessionCookie(SESSION) } }),
    );

    expect(await result.text()).toBe("app");
    expect(result.headers.getSetCookie()).toEqual([]);
    expect(result.headers.get("server-timing")).toMatch(/;desc=authorize, /u);
  } finally {
    await handler.dispose();
  }
});

it("authorizes cross-origin requests with their origin even when they carry a grant", async () => {
  const transport = routed(() =>
    Promise.resolve(Response.json({ ...AUTHORIZATION, allowedOrigin: CROSS_ORIGIN })),
  );
  const handler = makeHandler(transport);
  const cookie = `${sessionCookie(SESSION)}; ${await grantCookie({ session: SESSION })}`;

  try {
    const result = await call(
      handler,
      new Request(`${PUBLIC_URL}/api`, { headers: { cookie, origin: CROSS_ORIGIN } }),
    );

    expect(await result.text()).toBe("app");
    expect(await controlBody(transport)).toMatchObject({
      origin: CROSS_ORIGIN,
      purpose: "request",
    });
    expect(result.headers.get("access-control-allow-origin")).toBe(CROSS_ORIGIN);
    expect(result.headers.get("access-control-allow-credentials")).toBe("true");
    expect(result.headers.get("server-timing")).toMatch(/;desc=authorize, /u);
    expect(result.headers.getSetCookie()).toEqual([]);
  } finally {
    await handler.dispose();
  }
});

it("keeps preflights on the authorize path when a grant is present", async () => {
  const transport = routed(() =>
    Promise.resolve(Response.json({ status: "preflight", allowedOrigin: CROSS_ORIGIN })),
  );
  const handler = makeHandler(transport);
  const cookie = `${sessionCookie(SESSION)}; ${await grantCookie({ session: SESSION })}`;

  try {
    const result = await call(
      handler,
      new Request(`${PUBLIC_URL}/api`, {
        method: "OPTIONS",
        headers: { cookie, origin: CROSS_ORIGIN, "access-control-request-method": "POST" },
      }),
    );

    expect(result.status).toBe(204);
    expect(result.headers.get("access-control-allow-origin")).toBe(CROSS_ORIGIN);
    expect(result.headers.getSetCookie()).toEqual([]);
    expect(transport).toHaveBeenCalledOnce();
    expect(await controlBody(transport)).toEqual({
      hostname: new URL(PUBLIC_URL).hostname,
      origin: CROSS_ORIGIN,
      purpose: "preflight",
    });
  } finally {
    await handler.dispose();
  }
});

it("reuses only authorized answers and asks again after any other answer", async () => {
  const control = vi
    .fn<() => Promise<Response>>()
    .mockResolvedValueOnce(Response.json({ status: "unavailable", reason: "waiting_for_server" }))
    .mockResolvedValueOnce(Response.json({ status: "login" }))
    .mockRejectedValueOnce(new TypeError("fetch failed"))
    .mockResolvedValueOnce(Response.json(AUTHORIZATION));
  const transport = routed(control);
  const handler = makeHandler(transport);
  const request = () =>
    call(handler, new Request(PUBLIC_URL, { headers: { cookie: sessionCookie(SESSION) } }));

  try {
    const waiting = await request();
    const signedOut = await request();
    const down = await request();
    const authorized = await request();
    const reused = await request();

    expect([waiting, signedOut, down, authorized, reused].map(({ status }) => status)).toEqual([
      503, 401, 503, 200, 200,
    ]);
    expect(controlCalls(transport)).toHaveLength(4);
    expect(reused.headers.get("server-timing")).toMatch(/;desc=authorize, /u);
  } finally {
    await handler.dispose();
  }
});

it("lets concurrent requests without a grant each ask the backend", async () => {
  const gate = pendingResponse();
  const transport = routed(() => gate.response.then(() => Response.json(AUTHORIZATION)));
  const handler = makeHandler(transport);

  try {
    const requests = ["a", "b", "c"].map((name) =>
      call(
        handler,
        new Request(`${PUBLIC_URL}/${name}.js`, { headers: { cookie: sessionCookie(SESSION) } }),
      ),
    );

    await vi.waitFor(() => expect(controlCalls(transport)).toHaveLength(3));
    gate.resolve(new Response());
    const results = await Promise.all(requests);

    expect(results.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(transport).toHaveBeenCalledTimes(6);
  } finally {
    await handler.dispose();
  }
});

it("routes a WebSocket handshake carrying a grant without authorizing", async () => {
  const handshake = Object.defineProperties(new Response(null), {
    status: { value: 101 },
    webSocket: { value: null },
  });
  const transport = vi.fn<typeof fetch>().mockResolvedValue(handshake);
  const handler = makeHandler(transport);
  const context = executionContext();
  const grant = await grantCookie({ session: SESSION });

  try {
    const result = await call(
      handler,
      new Request(`${PUBLIC_URL}/__vite_hmr`, {
        headers: { upgrade: "websocket", cookie: `${sessionCookie(SESSION)}; ${grant}` },
      }),
      context,
    );
    const [targetUrl, target] = transport.mock.calls[0];

    expect(transport).toHaveBeenCalledOnce();
    expect(String(targetUrl)).toBe("https://sandbox-one.vercel.run/__vite_hmr");
    expect(new Headers(target?.headers).get("upgrade")).toBe("websocket");
    expect(new Headers(target?.headers).get(PREVIEW_VIEWER_HEADER)).toBe(
      await viewerKeyFor(SESSION),
    );
    expect(result.status).toBe(502);
    expect(result.headers.getSetCookie()).toEqual([]);
    expect(context.waitUntil).not.toHaveBeenCalled();
  } finally {
    await handler.dispose();
  }
});
