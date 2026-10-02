import { expect, it, vi } from "vitest";
import {
  AUTHORIZATION,
  CONTROL_URL,
  call,
  grantCookie,
  makeHandler,
  PUBLIC_URL,
  sessionCookie,
} from "#fixtures";

it("revalidates under a valid grant and withholds the app's 304 once access lapses", async () => {
  const modifiedAt = "Mon, 14 Sep 2026 12:00:00 GMT";
  const validatorHeaders = { etag: '"asset-v1"', "last-modified": modifiedAt };
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response("asset", { headers: validatorHeaders }))
    .mockResolvedValueOnce(new Response(null, { status: 304, headers: validatorHeaders }))
    .mockResolvedValueOnce(Response.json({ status: "unavailable", reason: "forbidden" }));
  const handler = makeHandler(transport);
  const granted = `${sessionCookie("session")}; ${await grantCookie({ session: "session" })}`;

  try {
    const first = await call(
      handler,
      new Request(`${PUBLIC_URL}/asset.js`, { headers: { cookie: granted } }),
    );

    expect(await first.text()).toBe("asset");
    expect(first.headers.get("cache-control")).toBe("private, no-cache");
    expect(transport).toHaveBeenCalledTimes(1);

    const conditionalHeaders = {
      "if-none-match": first.headers.get("etag") ?? "",
      "if-modified-since": first.headers.get("last-modified") ?? "",
    };
    const revalidated = await call(
      handler,
      new Request(`${PUBLIC_URL}/asset.js`, {
        headers: { ...conditionalHeaders, cookie: granted },
      }),
    );

    expect(revalidated.status).toBe(304);
    expect(revalidated.body).toBeNull();
    expect(revalidated.headers.get("etag")).toBe('"asset-v1"');
    expect(revalidated.headers.get("cache-control")).toBe("private, no-cache");
    expect(transport).toHaveBeenCalledTimes(2);
    const upstreamHeaders = new Headers(transport.mock.calls[1][1]?.headers);
    expect(upstreamHeaders.get("if-none-match")).toBe('"asset-v1"');
    expect(upstreamHeaders.get("if-modified-since")).toBe(modifiedAt);

    for (const index of [0, 1]) {
      expect(String(transport.mock.calls[index][0])).toBe(
        `${AUTHORIZATION.target.origin}/asset.js`,
      );
    }

    const expired = await grantCookie({ session: "session", expiresIn: -1000 });
    const denied = await call(
      handler,
      new Request(`${PUBLIC_URL}/asset.js`, {
        headers: { ...conditionalHeaders, cookie: `${sessionCookie("session")}; ${expired}` },
      }),
    );

    expect(denied.status).toBe(403);
    expect(denied.headers.get("cache-control")).toBe("private, no-store");
    expect(denied.headers.get("etag")).toBeNull();
    expect(transport).toHaveBeenCalledTimes(3);
    expect(String(transport.mock.calls[2][0])).toBe(CONTROL_URL);
    const control = await new Response(transport.mock.calls[2][1]?.body).text();
    expect(JSON.parse(control)).toMatchObject({ origin: null, purpose: "request" });
  } finally {
    await handler.dispose();
  }
});

it("preserves browser revalidation when the app omits validators from its 304", async () => {
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(AUTHORIZATION))
    .mockResolvedValueOnce(new Response(null, { status: 304 }));
  const handler = makeHandler(transport);

  try {
    const response = await call(
      handler,
      new Request(`${PUBLIC_URL}/asset.js`, { headers: { "if-none-match": '"asset-v1"' } }),
    );

    expect(response.status).toBe(304);
    expect(response.body).toBeNull();
    expect(response.headers.get("etag")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("private, no-cache");
    expect(transport).toHaveBeenCalledTimes(2);
    expect(new Headers(transport.mock.calls[1][1]?.headers).get("if-none-match")).toBe(
      '"asset-v1"',
    );
  } finally {
    await handler.dispose();
  }
});
