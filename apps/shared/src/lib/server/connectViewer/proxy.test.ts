import { Option } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONNECT_FIXTURE_API_ORIGIN } from "$lib/server/connectOgWireFixture";
import { runShared } from "$lib/server/runtime";
import { proxyConnectView } from "./proxy";

vi.mock("$env/static/private", () => ({ APP_DEPLOYMENT_ENV: "", CI: "", VERCEL: "" }));

vi.mock("$env/dynamic/private", () => ({ env: { APP_DEPLOYMENT_ENV: "dev" } }));

const VIEW = { connectionId: "cmconnect7k2m9x", key: "q3Vb8Zp1-xY_4mT0" };

const TOKEN = "viewer-token";

const backend = vi.fn<(request: Request) => Promise<Response>>();

const sent = () => {
  const request = backend.mock.lastCall?.[0];
  if (request === undefined) throw new Error("no request reached the backend");

  return request;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  backend.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => backend(new Request(input, init))),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("proxyConnectView", () => {
  it("forwards a read to the keyed view route with the session as a bearer token", async () => {
    backend.mockResolvedValue(json({ circleName: "Rocicorp" }));

    const response = await runShared(
      proxyConnectView({
        view: VIEW,
        path: "conversations",
        token: Option.some(TOKEN),
        request: { method: "GET", search: "?limit=25" },
      }),
    );

    expect(sent().url).toBe(
      `${CONNECT_FIXTURE_API_ORIGIN}/connect/view/${VIEW.connectionId}/${VIEW.key}/conversations?limit=25`,
    );
    expect(sent().headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(sent().headers.get("cookie")).toBeNull();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ circleName: "Rocicorp" });
  });

  it("passes the backend's sign-in failure through untouched", async () => {
    backend.mockResolvedValue(json({ _tag: "ConnectViewSignInRequiredError" }, 401));

    const response = await runShared(
      proxyConnectView({
        view: VIEW,
        path: "circle",
        token: Option.none(),
        request: { method: "GET", search: "" },
      }),
    );

    expect(sent().headers.get("authorization")).toBeNull();
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ _tag: "ConnectViewSignInRequiredError" });
  });

  it("re-encodes each path segment of a nested read", async () => {
    backend.mockResolvedValue(json({}));

    await runShared(
      proxyConnectView({
        view: VIEW,
        path: "conversations/post one/calls/call_1",
        token: Option.some(TOKEN),
        request: { method: "GET", search: "" },
      }),
    );

    expect(new URL(sent().url).pathname).toBe(
      `/connect/view/${VIEW.connectionId}/${VIEW.key}/conversations/post%20one/calls/call_1`,
    );
  });

  it("forwards a chat read with its window and conversation params", async () => {
    backend.mockResolvedValue(json({ items: [] }));

    const response = await runShared(
      proxyConnectView({
        view: VIEW,
        path: "chat",
        token: Option.some(TOKEN),
        request: { method: "GET", search: "?around=message_1&conversation=post_1" },
      }),
    );

    expect(sent().url).toBe(
      `${CONNECT_FIXTURE_API_ORIGIN}/connect/view/${VIEW.connectionId}/${VIEW.key}/chat?around=message_1&conversation=post_1`,
    );
    expect(sent().headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(response.status).toBe(200);
  });

  it("posts the opened beacon and answers its empty 204", async () => {
    backend.mockResolvedValue(new Response(null, { status: 204 }));

    const response = await runShared(
      proxyConnectView({
        view: VIEW,
        path: "opened",
        token: Option.some(TOKEN),
        request: { method: "POST", body: JSON.stringify({ kind: "circle" }) },
      }),
    );

    expect(sent().method).toBe("POST");
    expect(await sent().json()).toEqual({ kind: "circle" });
    expect(response.status).toBe(204);
    expect(response.body).toBeNull();
  });

  it.each([
    { method: "GET", path: "auth/begin" },
    { method: "GET", path: "start" },
    { method: "GET", path: "opened" },
    { method: "POST", path: "circle" },
    { method: "GET", path: "conversations/post_1/replies/extra" },
    { method: "GET", path: "chat/extra" },
    { method: "POST", path: "chat" },
  ] as const)("refuses $method $path without reaching the backend", async ({ method, path }) => {
    const request =
      method === "GET" ? ({ method, search: "" } as const) : ({ method, body: "{}" } as const);

    const response = await runShared(
      proxyConnectView({ view: VIEW, path, token: Option.some(TOKEN), request }),
    );

    expect(response.status).toBe(404);
    expect(backend).not.toHaveBeenCalled();
  });

  it("answers 503 when the backend can't be reached", async () => {
    backend.mockRejectedValue(new TypeError("fetch failed"));

    const response = await runShared(
      proxyConnectView({
        view: VIEW,
        path: "circle",
        token: Option.some(TOKEN),
        request: { method: "GET", search: "" },
      }),
    );

    expect(response.status).toBe(503);
  });
});
