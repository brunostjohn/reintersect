import type { ViewerSurface } from "$lib/workspaceBanner/viewerCallWire";
import type { RequestHandler } from "./$types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { config, GET } from "./+server";

vi.mock("$env/static/private", () => ({
  APP_DEPLOYMENT_ENV: "",
  CI: "",
  VERCEL: "",
  SHARED_ISR_BYPASS_TOKEN: "",
}));

vi.mock("$env/dynamic/private", () => ({ env: { APP_DEPLOYMENT_ENV: "production" } }));

type RequestEvent = Parameters<RequestHandler>[0];

const TOKEN = "rcp4k2m9x7sharedrcp4k2m9x7sharedrcp4k2m9x7s";

const SESSION_COOKIE = "__Secure-reintersect.session_token=abc.signature";

const MEMBER = {
  member: true,
  url: "https://app.reintersect.com/circles/launch/conversation/post-1/call/call-1/summary?source=share",
  circle: { name: "Launch crew", emoji: "🚀" },
  workspace: null,
};

const backendAnswering = (answer: () => Response) =>
  vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => Promise.resolve(answer()));

const requestViewerCall = (cookie: string | null, surface: ViewerSurface = "recap") => {
  const headers = cookie === null ? undefined : { cookie };
  const request = new Request(`https://shared.reintersect.com/api/viewer/${surface}/${TOKEN}`, {
    headers,
  });

  return GET({ params: { surface, token: TOKEN }, request } as unknown as RequestEvent);
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("viewer call route", () => {
  it("never joins the ISR cache", () => {
    expect(config).toEqual({ isr: false });
  });

  it("answers not a member without asking the backend when there is no session", async () => {
    const backend = backendAnswering(() => Response.json(MEMBER));

    vi.stubGlobal("fetch", backend);

    const response = await requestViewerCall("theme=dark");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ member: false });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("cookie");
    expect(backend).not.toHaveBeenCalled();
  });

  it.each([
    ["recap", "call-recap"],
    ["rsvp", "call-rsvp"],
    ["link", "public-link"],
  ] as const)(
    "offers a member the original from the %s page in one backend call, forwarding only the session cookie",
    async (surface, resource) => {
      const backend = backendAnswering(() => Response.json(MEMBER));

      vi.stubGlobal("fetch", backend);

      const response = await requestViewerCall(`theme=dark; ${SESSION_COOKIE}; ph_id=abc`, surface);
      const urls = backend.mock.calls.map(([input]) => String(input));
      const cookies = backend.mock.calls.map(([input, init]) =>
        new Request(input, init).headers.get("cookie"),
      );

      expect(await response.json()).toEqual(MEMBER);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(urls).toEqual([`https://api.reintersect.com/share-viewer/${resource}/${TOKEN}`]);
      expect(cookies).toEqual([SESSION_COOKIE]);
    },
  );

  it("names the workspace when the call lives in another one", async () => {
    const elsewhere = {
      ...MEMBER,
      url: "https://app.reintersect.com/open/org-2/circles/launch/conversation/post-1/call/call-1/summary?source=share",
      workspace: { name: "Northwind" },
    };

    vi.stubGlobal(
      "fetch",
      backendAnswering(() => Response.json(elsewhere)),
    );

    expect(await (await requestViewerCall(SESSION_COOKIE)).json()).toEqual(elsewhere);
  });

  it("answers not a member for someone outside the circle", async () => {
    vi.stubGlobal(
      "fetch",
      backendAnswering(() => Response.json({ member: false })),
    );

    const response = await requestViewerCall(SESSION_COOKIE);

    expect(await response.json()).toEqual({ member: false });
  });

  it("answers not a member when the backend fails, instead of an error", async () => {
    vi.stubGlobal(
      "fetch",
      backendAnswering(() => new Response(null, { status: 503 })),
    );

    const response = await requestViewerCall(SESSION_COOKIE, "rsvp");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ member: false });
  });

  it("answers not a member when the backend refuses a public link", async () => {
    vi.stubGlobal(
      "fetch",
      backendAnswering(() => Response.json({ _tag: "RateLimitError" }, { status: 429 })),
    );

    const response = await requestViewerCall(SESSION_COOKIE, "link");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ member: false });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("answers not a member when the session has expired", async () => {
    const backend = vi.fn(() =>
      Promise.resolve(Response.json({ _tag: "UnauthorizedError" }, { status: 401 })),
    );

    vi.stubGlobal("fetch", backend);

    const response = await requestViewerCall(SESSION_COOKIE);

    expect(await response.json()).toEqual({ member: false });
    expect(backend).toHaveBeenCalledOnce();
  });

  it("answers not a member when the backend is too slow to answer", async () => {
    const backend = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );

    vi.stubGlobal("fetch", backend);

    const response = await requestViewerCall(SESSION_COOKIE);

    expect(await response.json()).toEqual({ member: false });
    expect(backend).toHaveBeenCalledOnce();
  });

  it("refuses a link that isn't a web address", async () => {
    vi.stubGlobal(
      "fetch",
      backendAnswering(() => Response.json({ ...MEMBER, url: "javascript:alert(1)" })),
    );

    const response = await requestViewerCall(SESSION_COOKIE);

    expect(await response.json()).toEqual({ member: false });
  });
});
