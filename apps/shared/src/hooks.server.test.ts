import type { Handle, HandleFetch } from "@sveltejs/kit";
import { Effect, Option } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handle, handleFetch } from "./hooks.server";

vi.mock("$env/static/private", () => ({
  APP_DEPLOYMENT_ENV: "",
  CI: "",
  VERCEL: "",
  SHARED_ISR_BYPASS_TOKEN: "",
}));

const envReads = vi.hoisted(() => ({ count: 0 }));

vi.mock("$env/dynamic/private", () => ({
  env: new Proxy<Record<string, string>>(
    { STACK_BACKEND_PORT: "4123" },
    {
      get: (target, name) => {
        envReads.count += 1;

        return Reflect.get(target, name);
      },
    },
  ),
}));

type HandleInput = Parameters<Handle>[0];

type HandleFetchInput = Parameters<HandleFetch>[0];

const SHARE_ORIGIN = "https://shared.stack.reintersect.local:1355";

const fetchThrough = async (url: string, pageOrigin = SHARE_ORIGIN) => {
  const fetch = vi.fn((request: Request) => Promise.resolve(new Response(request.url)));

  await handleFetch({
    event: { url: new URL(`${pageOrigin}/call/rcp4k2m9x7shared`) },
    request: new Request(url),
    fetch,
  } as unknown as HandleFetchInput);

  return fetch.mock.calls[0]?.[0].url;
};

const handleWith = (response: Response, path = "/call/rcp4k2m9x7shared") => {
  const url = new URL(path, "https://shared.reintersect.com");
  const resolve = vi.fn(() => response);

  return handle({
    event: { url, request: new Request(url), locals: {} },
    resolve,
  } as unknown as HandleInput);
};

const SESSION_COOKIE = "__Secure-reintersect-localdev.session_token=abc.signature";

const resolveWithCookie = async (cookie: string) => {
  const locals = {} as App.Locals;
  const url = new URL("https://shared.reintersect.com/call/rcp4k2m9x7shared");

  await handle({
    event: { url, request: new Request(url, { headers: { cookie } }), locals },
    resolve: vi.fn(() => new Response("<!doctype html>")),
  } as unknown as HandleInput);

  return locals;
};

describe("shared response headers", () => {
  it("marks every response noindex and applies the security headers", async () => {
    const response = await handleWith(
      new Response("<!doctype html>", { headers: { "content-type": "text/html" } }),
    );

    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive");
    expect(response.headers.get("referrer-policy")).toBe("same-origin");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("permissions-policy")).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
    expect(response.headers.get("content-type")).toBe("text/html");
  });

  it.each([
    "/call/rcp4k2m9x7shared",
    "/call/rcp4k2m9x7shared/og.png",
    "/rsvp/rsvp_token_1",
    "/rsvp/rsvp_token_1/invite.ics",
    "/connect/conn_1/key_1/c/post_1/call/call_1",
  ])("keeps %s out of search engines", async (path) => {
    const response = await handleWith(new Response("<!doctype html>"), path);

    expect(response.headers.get("x-robots-tag")).toMatch(/^noindex, nofollow\b/u);
  });

  it("leaves caching of ISR pages and 404s to Vercel", async () => {
    const page = await handleWith(new Response("<!doctype html>"));
    const missing = await handleWith(new Response("gone", { status: 404 }));

    expect(page.headers.get("cache-control")).toBeNull();
    expect(missing.headers.get("cache-control")).toBeNull();
  });

  it("adds no per-request header, so a cached page stays byte-identical", async () => {
    const first = await handleWith(new Response("<!doctype html>"));
    const second = await handleWith(new Response("<!doctype html>"));

    expect([...first.headers]).toEqual([...second.headers]);
  });

  it.each([500, 503])("keeps a %s out of every cache", async (status) => {
    const response = await handleWith(new Response(null, { status }));

    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("keeps the status and body of the resolved response", async () => {
    const response = await handleWith(new Response("gone", { status: 404 }));

    expect(response.status).toBe(404);
    expect(await response.text()).toBe("gone");
  });

  it("works on responses with immutable headers", async () => {
    const response = await handleWith(Response.redirect("https://reintersect.com", 307));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://reintersect.com/");
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive");
  });
});

describe("public link embed framing", () => {
  const TOKEN = "q3Vb8Zp1-xY_4mT0wLr9sKc2dNe7hJa5uGf6iOo8PzE";

  const POLICY = "default-src 'self'; frame-ancestors 'none'; base-uri 'self'";

  const page = () =>
    new Response("<!doctype html>", { headers: { "content-security-policy": POLICY } });

  it.each([`/embed/post/${TOKEN}`, `/embed/decision/${TOKEN}`, `/embed/chat/${TOKEN}`])(
    "lets any site frame the %s card and changes nothing else in the policy",
    async (path) => {
      const response = await handleWith(page(), path);

      expect(response.headers.has("x-frame-options")).toBe(false);
      expect(response.headers.get("content-security-policy")).toBe(
        "default-src 'self'; frame-ancestors *; base-uri 'self'",
      );
      expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive");
    },
  );

  it("frames a dead embed's missing card too", async () => {
    const response = await handleWith(new Response("gone", { status: 404 }), "/embed/post/short");

    expect(response.headers.has("x-frame-options")).toBe(false);
  });

  it.each([`/post/${TOKEN}`, `/chat/${TOKEN}`, "/call/rcp4k2m9x7shared", `/embed/call/${TOKEN}`])(
    "keeps %s unframeable",
    async (path) => {
      const response = await handleWith(page(), path);

      expect(response.headers.get("x-frame-options")).toBe("DENY");
      expect(response.headers.get("content-security-policy")).toBe(POLICY);
    },
  );
});

describe("page status from the universal load", () => {
  it("answers the status the recap page asked for and drops the header", async () => {
    const missing = await handleWith(
      new Response("<!doctype html>", { headers: { "x-shared-status": "404" } }),
    );
    const writing = await handleWith(
      new Response("<!doctype html>", { headers: { "x-shared-status": "503" } }),
    );

    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBeNull();
    expect(writing.status).toBe(503);
    expect(writing.headers.get("cache-control")).toBe("private, no-store");
    expect(missing.headers.has("x-shared-status")).toBe(false);
    expect(await writing.text()).toBe("<!doctype html>");
  });

  it("adds the page's Link entry after SvelteKit's preloads and drops the header", async () => {
    const preload = '</_app/immutable/entry/start.js>; rel="modulepreload"; nopush';
    const oembed = '<https://shared.reintersect.com/oembed?url=x>; rel="alternate"';
    const response = await handleWith(
      new Response("<!doctype html>", {
        headers: { link: preload, "x-shared-append-link": oembed },
      }),
    );

    expect(response.headers.get("link")).toBe(`${preload}, ${oembed}`);
    expect(response.headers.has("x-shared-append-link")).toBe(false);
  });

  it("sets the page's Link entry alone when SvelteKit preloads nothing", async () => {
    const oembed = '<https://shared.reintersect.com/oembed?url=x>; rel="alternate"';
    const response = await handleWith(
      new Response("<!doctype html>", { headers: { "x-shared-append-link": oembed } }),
    );

    expect(response.headers.get("link")).toBe(oembed);
  });
});

describe("server-side fetches from universal loads", () => {
  it("sends the same-origin backend proxy path straight to the backend", async () => {
    await expect(
      fetchThrough(`${SHARE_ORIGIN}/__api/call-recap/rcp4k2m9x7shared/events?retry=1`),
    ).resolves.toBe("http://127.0.0.1:4123/call-recap/rcp4k2m9x7shared/events?retry=1");
  });

  it("routes the https proxy path when the Portless proxy hands the page plain http", async () => {
    await expect(
      fetchThrough(
        `${SHARE_ORIGIN}/__api/connect/view/conn/key/circle`,
        SHARE_ORIGIN.replace("https:", "http:"),
      ),
    ).resolves.toBe("http://127.0.0.1:4123/connect/view/conn/key/circle");
  });

  it("leaves every other request as it is", async () => {
    await expect(
      fetchThrough("https://api.reintersect.com/call-recap/rcp4k2m9x7shared/events?retry=1"),
    ).resolves.toBe("https://api.reintersect.com/call-recap/rcp4k2m9x7shared/events?retry=1");
    await expect(fetchThrough(`${SHARE_ORIGIN}/call/other`)).resolves.toBe(
      `${SHARE_ORIGIN}/call/other`,
    );
  });
});

describe("the signed-in viewer", () => {
  const backend = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
    Promise.resolve(Response.json({ userId: "user-1", workspaceId: "workspace-1" })),
  );

  afterEach(() => {
    backend.mockClear();
    vi.unstubAllGlobals();
  });

  it("resolves a page without asking the backend who is viewing, even with a session", async () => {
    vi.stubGlobal("fetch", backend);
    envReads.count = 0;

    await resolveWithCookie(`theme=dark; ${SESSION_COOKIE}`);

    expect(backend).not.toHaveBeenCalled();
    expect(envReads.count).toBe(0);
  });

  it("answers no viewer without a backend call when there is no session cookie", async () => {
    vi.stubGlobal("fetch", backend);

    const locals = await resolveWithCookie("theme=dark; reintersect.session_token=production");

    expect(await Effect.runPromise(locals.viewer)).toEqual(Option.none());
    expect(backend).not.toHaveBeenCalled();
  });

  it("asks the backend once, with only the session cookie, however often it is read", async () => {
    vi.stubGlobal("fetch", backend);

    const locals = await resolveWithCookie(`theme=dark; ${SESSION_COOKIE}; ph_id=abc`);

    const first = await Effect.runPromise(locals.viewer);
    const second = await Effect.runPromise(locals.viewer);
    const [input, init] = backend.mock.calls[0] ?? [];
    const request = new Request(input ?? "", init);

    expect(first).toEqual(
      Option.some({ userId: "user-1", workspaceId: Option.some("workspace-1") }),
    );
    expect(second).toEqual(first);
    expect(backend).toHaveBeenCalledOnce();
    expect(request.url).toBe("http://127.0.0.1:4123/share-viewer");
    expect(request.headers.get("cookie")).toBe(SESSION_COOKIE);
  });
});
