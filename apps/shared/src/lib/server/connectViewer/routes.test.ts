import type { Cookies } from "@sveltejs/kit";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Effect, Logger, Option } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONNECT_FIXTURE_API_ORIGIN } from "$lib/server/connectOgWireFixture";
import { provideShared, runShared } from "$lib/server/runtime";
import { redeemViewerHandoff, signOutViewer, viewerAuthPage, viewerStartRedirect } from "./routes";

vi.mock("$env/static/private", () => ({ APP_DEPLOYMENT_ENV: "", CI: "", VERCEL: "" }));

vi.mock("$env/dynamic/private", () => ({ env: { APP_DEPLOYMENT_ENV: "dev" } }));

const VIEW = { connectionId: "cmconnect7k2m9x", key: "q3Vb8Zp1-xY_4mT0" };

const HOME = `/connect/${VIEW.connectionId}/${VIEW.key}`;

const VIEW_API = `${CONNECT_FIXTURE_API_ORIGIN}/connect/view/${VIEW.connectionId}/${VIEW.key}`;

const COOKIE = `rc_view_${VIEW.connectionId}`;

const SIGN_IN_COOKIE = `rc_view_signin_${VIEW.connectionId}`;

const BROWSER_NONCE = "browser-nonce";

const SESSION_COOKIE = JSON.stringify({
  token: "viewer-token",
  displayName: "Aaron Boodman",
  provider: "slack",
});

const GATE = {
  hostWorkspaceName: "Acme",
  hostWorkspaceLogoUrl: null,
  provider: "slack",
  state: "open",
};

const backend = vi.fn<(request: Request) => Promise<Response>>();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const fakeCookies = (entries: Record<string, string> = {}) => {
  const jar = new Map(Object.entries(entries));
  const cookies = {
    get: (name: string) => jar.get(name),
    set: (name: string, value: string) => {
      jar.set(name, value);
    },
    delete: (name: string) => {
      jar.delete(name);
    },
  };

  return { jar, cookies: cookies as unknown as Cookies };
};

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

describe("redeemViewerHandoff", () => {
  it("stores the session and returns the reader to the page they started from", async () => {
    backend.mockResolvedValue(
      json({
        token: "fresh-token",
        expiresAt: "2026-11-03T09:00:00.000Z",
        displayName: "Aaron Boodman",
        avatarUrl: null,
        provider: "slack",
      }),
    );
    const { jar, cookies } = fakeCookies({
      [`rc_view_return_${VIEW.connectionId}`]: `${HOME}/c/post_1`,
      [SIGN_IN_COOKIE]: BROWSER_NONCE,
    });

    const destination = await runShared(redeemViewerHandoff({ cookies, view: VIEW, handoff: "h" }));

    expect(await backend.mock.lastCall?.[0].json()).toEqual({
      handoff: "h",
      binding: hashSecret(BROWSER_NONCE),
    });
    expect(destination).toEqual(Option.some(`${HOME}/c/post_1`));
    expect(JSON.parse(jar.get(COOKIE) ?? "null")).toEqual({
      token: "fresh-token",
      displayName: "Aaron Boodman",
      provider: "slack",
    });
    expect(jar.has(`rc_view_return_${VIEW.connectionId}`)).toBe(false);
    expect(jar.has(SIGN_IN_COOKIE)).toBe(false);
  });

  it("sets nothing when the backend refuses the handoff", async () => {
    backend.mockResolvedValue(json({ _tag: "ConnectViewSignInRequiredError" }, 401));
    const { jar, cookies } = fakeCookies({ [SIGN_IN_COOKIE]: BROWSER_NONCE });

    const destination = await runShared(redeemViewerHandoff({ cookies, view: VIEW, handoff: "h" }));

    expect(destination).toEqual(Option.none());
    expect(jar.size).toBe(0);
  });

  it("logs a handoff the backend could not answer and sets nothing", async () => {
    backend.mockResolvedValue(new Response(null, { status: 503 }));
    const { jar, cookies } = fakeCookies({ [SIGN_IN_COOKIE]: BROWSER_NONCE });
    const warnings: Array<unknown> = [];
    const capture = Logger.make(({ logLevel, message, annotations }) => {
      if (logLevel._tag === "Warning") warnings.push({ message, annotations: [...annotations] });
    });

    const destination = await Effect.runPromise(
      provideShared(redeemViewerHandoff({ cookies, view: VIEW, handoff: "h" })).pipe(
        Effect.provide(Logger.replace(Logger.defaultLogger, capture)),
      ),
    );

    expect(destination).toEqual(Option.none());
    expect(jar.has(COOKIE)).toBe(false);
    expect(warnings).toEqual([
      {
        message: ["Connect viewer sign-in handoff did not reach the backend"],
        annotations: [["reason", "upstream"]],
      },
    ]);
  });

  it("never asks the backend for a handoff this browser didn't start", async () => {
    const { jar, cookies } = fakeCookies();

    const destination = await runShared(redeemViewerHandoff({ cookies, view: VIEW, handoff: "h" }));

    expect(destination).toEqual(Option.none());
    expect(backend).not.toHaveBeenCalled();
    expect(jar.size).toBe(0);
  });

  it("keeps the name of someone outside the channel on the server, not in the URL", async () => {
    backend.mockResolvedValue(
      json({ _tag: "ConnectViewNotOnRosterError", displayName: "Omar Haddad" }, 403),
    );
    const { jar, cookies } = fakeCookies({ [SIGN_IN_COOKIE]: BROWSER_NONCE });

    const destination = await runShared(redeemViewerHandoff({ cookies, view: VIEW, handoff: "h" }));

    expect(destination).toEqual(Option.some(`${HOME}/auth?gate=not_member`));
    expect(jar.get(`rc_view_as_${VIEW.connectionId}`)).toBe("Omar Haddad");
    expect(jar.has(COOKIE)).toBe(false);
    expect(jar.has(SIGN_IN_COOKIE)).toBe(false);
  });
});

describe("viewerAuthPage", () => {
  it("reads the gate for a page view and the outcome the provider sent", async () => {
    backend.mockResolvedValue(json(GATE));

    const page = await runShared(
      viewerAuthPage({
        cookies: fakeCookies().cookies,
        view: VIEW,
        searchParams: new URLSearchParams({ gate: "pending" }),
      }),
    );

    expect(backend.mock.lastCall?.[0].url).toBe(`${VIEW_API}/gate?purpose=page`);
    expect(page).toEqual({ outcome: { kind: "pending" }, gate: GATE, failure: null });
  });

  it("names someone outside the channel from the cookie the handoff left", async () => {
    backend.mockResolvedValue(json(GATE));
    const { cookies } = fakeCookies({ [`rc_view_as_${VIEW.connectionId}`]: "Omar Haddad" });

    const page = await runShared(
      viewerAuthPage({
        cookies,
        view: VIEW,
        searchParams: new URLSearchParams({ gate: "not_member", as: "Mallory" }),
      }),
    );

    expect(page.outcome).toEqual({ kind: "notMember", displayName: "Omar Haddad" });
  });

  it("shows a failed sign-in for a handoff that didn't redeem", async () => {
    backend.mockResolvedValue(json(GATE));

    const page = await runShared(
      viewerAuthPage({
        cookies: fakeCookies().cookies,
        view: VIEW,
        searchParams: new URLSearchParams({ handoff: "spent" }),
      }),
    );

    expect(page.outcome).toEqual({ kind: "failed" });
  });

  it("marks an unknown link invalid", async () => {
    backend.mockResolvedValue(json({ _tag: "ConnectLinkInvalidError" }, 404));

    const page = await runShared(
      viewerAuthPage({
        cookies: fakeCookies().cookies,
        view: VIEW,
        searchParams: new URLSearchParams(),
      }),
    );

    expect(page).toMatchObject({ gate: null, failure: "invalid" });
  });
});

describe("signOutViewer", () => {
  it("revokes the session on the backend and clears the cookie", async () => {
    backend.mockResolvedValue(new Response(null, { status: 204 }));
    const { jar, cookies } = fakeCookies({ [COOKIE]: SESSION_COOKIE });

    const destination = await runShared(signOutViewer({ cookies, view: VIEW }));

    expect(backend.mock.lastCall?.[0].url).toBe(`${VIEW_API}/auth/signout`);
    expect(backend.mock.lastCall?.[0].headers.get("authorization")).toBe("Bearer viewer-token");
    expect(jar.has(COOKIE)).toBe(false);
    expect(destination).toBe(HOME);
  });

  it("still clears the cookie when the backend is down", async () => {
    backend.mockResolvedValue(new Response(null, { status: 503 }));
    const { jar, cookies } = fakeCookies({ [COOKIE]: SESSION_COOKIE });

    await runShared(signOutViewer({ cookies, view: VIEW }));

    expect(jar.has(COOKIE)).toBe(false);
  });
});

describe("viewerStartRedirect", () => {
  const start = `http://localhost:5173${HOME}/start`;

  it("sends a reader without a session back to the gate", async () => {
    const destination = await runShared(
      viewerStartRedirect({ cookies: fakeCookies().cookies, view: VIEW }),
    );

    expect(destination).toBe(HOME);
    expect(backend).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: "the dashboard start page with the invite",
      response: () => json({ inviteToken: "invite-1" }),
      destination: `${start}?connectInvite=invite-1`,
    },
    {
      name: "the gate when the session lapsed",
      response: () => json({ _tag: "ConnectViewSignInRequiredError" }, 401),
      destination: HOME,
    },
    {
      name: "an ended start when the connection ended",
      response: () => json({ _tag: "ConnectConversionUnavailableError" }, 409),
      destination: `${start}?failure=ended`,
    },
    {
      name: "a rate-limited start",
      response: () => json({ _tag: "RateLimitError", message: "slow down" }, 429),
      destination: `${start}?failure=rate_limited`,
    },
    {
      name: "a failed start when the backend is down",
      response: () => new Response(null, { status: 503 }),
      destination: `${start}?failure=failed`,
    },
  ])("sends a signed-in reader to $name", async ({ response, destination }) => {
    backend.mockImplementation(() => Promise.resolve(response()));
    const { cookies } = fakeCookies({ [COOKIE]: SESSION_COOKIE });

    expect(await runShared(viewerStartRedirect({ cookies, view: VIEW }))).toBe(destination);
    expect(backend.mock.lastCall?.[0].url).toBe(`${VIEW_API}/start`);
    expect(backend.mock.lastCall?.[0].headers.get("authorization")).toBe("Bearer viewer-token");
  });
});
