import { QueryClient } from "@tanstack/svelte-query";
import { describe, expect, it, vi } from "vitest";
import {
  beginJoinChatInstall,
  JoinInviteState,
  JoinRequestError,
  joinInviteQuery,
  joinRequestFailure,
} from "./joinRequests";

const BACKEND_URL = "https://api.reintersect.test/";

const TOKEN = "invite_token-1";

const INVITE_URL = `https://api.reintersect.test/connect/invite/${TOKEN}`;

const BEGIN_URL = "https://api.reintersect.test/connect/slack/install/begin";

const DISCORD_BEGIN_URL = "https://api.reintersect.test/connect/discord/install/begin";

const PARTIES = {
  connectionId: "connection-1",
  hostOrganizationId: "org-1",
  hostWorkspaceName: "Northwind",
  hostWorkspaceLogoUrl: null,
  invitedBy: { id: "member-1", name: "Mara Quinn", avatarUrl: null },
};

const OPEN_WIRE = {
  _tag: "open",
  ...PARTIES,
  circleName: "Launch partners",
  circleEmoji: "🚀",
  expiresAt: "2026-10-14T12:00:00.000Z",
  paths: ["slack", "reintersect"],
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const fakeFetch = (respond: () => Response | Promise<Response>) =>
  vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => Promise.resolve(respond()));

const readInvite = (fetch: typeof globalThis.fetch) =>
  new QueryClient().fetchQuery(joinInviteQuery({ backendUrl: BACKEND_URL, fetch, token: TOKEN }));

const requestUrl = (input: RequestInfo | URL) =>
  input instanceof Request ? input.url : String(input);

describe("joinInviteQuery", () => {
  it("reads an open invite from the token's endpoint", async () => {
    const fetch = fakeFetch(() => json(OPEN_WIRE));
    const state = await readInvite(fetch);

    expect(fetch).toHaveBeenCalledOnce();
    expect(requestUrl(fetch.mock.calls[0]?.[0] ?? "")).toBe(INVITE_URL);
    expect(state._tag).toBe("Open");
    expect(state).toMatchObject({
      invite: {
        ...PARTIES,
        circleName: "Launch partners",
        circleEmoji: "🚀",
        paths: ["slack", "reintersect"],
      },
    });
  });

  it.each(["expired", "consumed", "revoked"] as const)(
    "keeps a %s invite's parties for the closed page",
    async (reason) => {
      const state = await readInvite(fakeFetch(() => json({ _tag: "closed", reason, ...PARTIES })));

      expect(state).toStrictEqual(JoinInviteState.Closed({ reason, parties: PARTIES }));
    },
  );

  it("resolves the inviter's backend-relative avatar against the backend", async () => {
    const invitedBy = { ...PARTIES.invitedBy, avatarUrl: "/connect/avatar/member-1/key-1" };
    const resolved = {
      ...invitedBy,
      avatarUrl: "https://api.reintersect.test/connect/avatar/member-1/key-1",
    };

    const open = await readInvite(fakeFetch(() => json({ ...OPEN_WIRE, invitedBy })));
    const closed = await readInvite(
      fakeFetch(() => json({ _tag: "closed", reason: "expired", ...PARTIES, invitedBy })),
    );

    expect(open).toMatchObject({ invite: { invitedBy: resolved } });
    expect(closed).toStrictEqual(
      JoinInviteState.Closed({ reason: "expired", parties: { ...PARTIES, invitedBy: resolved } }),
    );
  });

  it("names an unknown token without failing the query", async () => {
    const state = await readInvite(
      fakeFetch(() => json({ _tag: "ConnectInviteInvalidError", reason: "unknown" }, 404)),
    );

    expect(state).toStrictEqual(JoinInviteState.Unknown());
  });

  it.each([
    [429, "rateLimited"],
    [500, "upstream"],
    [503, "upstream"],
  ] as const)("answers %i as unavailable (%s)", async (status, reason) => {
    const state = await readInvite(fakeFetch(() => new Response(null, { status })));

    expect(state).toStrictEqual(JoinInviteState.Unavailable({ reason }));
  });

  it("answers a network failure as unreachable", async () => {
    const state = await readInvite(vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));

    expect(state).toStrictEqual(JoinInviteState.Unavailable({ reason: "unreachable" }));
  });

  it("treats an invite that doesn't match the schema as a defect", async () => {
    await expect(readInvite(fakeFetch(() => json({ _tag: "open" })))).rejects.toBeDefined();
  });

  it("keys the cache by token and stays fresh through hydration", () => {
    const options = joinInviteQuery({ backendUrl: BACKEND_URL, fetch, token: TOKEN });

    expect(options.queryKey).toStrictEqual(["connect-join", TOKEN, "invite"]);
    expect(options.staleTime).toBeGreaterThan(0);
    expect(options.retry).toBe(false);
  });
});

describe("beginJoinChatInstall for Slack", () => {
  it("posts the token without credentials and returns Slack's authorize URL", async () => {
    const fetch = fakeFetch(() => json({ authorizeUrl: "https://slack.com/oauth/v2/authorize" }));
    const result = await beginJoinChatInstall({
      provider: "slack",
      backendUrl: BACKEND_URL,
      fetch,
      token: TOKEN,
    });
    const [input, init] = fetch.mock.calls[0] ?? [];
    const request = input instanceof Request ? input : new Request(requestUrl(input ?? ""), init);

    expect(result).toStrictEqual({ authorizeUrl: "https://slack.com/oauth/v2/authorize" });
    expect(request.url).toBe(BEGIN_URL);
    expect(request.method).toBe("POST");
    expect(request.credentials).not.toBe("include");
    expect(await request.clone().json()).toStrictEqual({ token: TOKEN });
  });

  it("rejects with the backend's tagged failure", async () => {
    const error = await beginJoinChatInstall({
      provider: "slack",
      backendUrl: BACKEND_URL,
      fetch: fakeFetch(() => json({ _tag: "ConnectInviteInvalidError", reason: "consumed" }, 404)),
      token: TOKEN,
    }).catch((failure: unknown) => failure);

    expect(error).toBeInstanceOf(JoinRequestError);
    expect(joinRequestFailure(error)).toMatchObject({
      _tag: "Some",
      value: { _tag: "ConnectInviteInvalidError", reason: "consumed" },
    });
  });

  it("rejects without a failure when the body isn't a tagged error", async () => {
    const error = await beginJoinChatInstall({
      provider: "slack",
      backendUrl: BACKEND_URL,
      fetch: fakeFetch(() => new Response("Bad gateway", { status: 502 })),
      token: TOKEN,
    }).catch((failure: unknown) => failure);

    expect(error).toStrictEqual(new JoinRequestError({ status: 502, failure: null }));
    expect(joinRequestFailure(error)._tag).toBe("None");
  });
});

describe("beginJoinChatInstall for Discord", () => {
  it("posts the invite token without credentials and returns Discord's authorize URL", async () => {
    const authorizeUrl = "https://discord.com/oauth2/authorize?client_id=1";
    const fetch = fakeFetch(() => json({ authorizeUrl }));
    const result = await beginJoinChatInstall({
      provider: "discord",
      backendUrl: BACKEND_URL,
      fetch,
      token: TOKEN,
    });
    const [input, init] = fetch.mock.calls[0] ?? [];
    const request = input instanceof Request ? input : new Request(requestUrl(input ?? ""), init);

    expect(result).toStrictEqual({ authorizeUrl });
    expect(request.url).toBe(DISCORD_BEGIN_URL);
    expect(request.method).toBe("POST");
    expect(request.credentials).not.toBe("include");
    expect(await request.clone().json()).toStrictEqual({ inviteToken: TOKEN });
  });

  it("rejects with the backend's tagged failure", async () => {
    const error = await beginJoinChatInstall({
      provider: "discord",
      backendUrl: BACKEND_URL,
      fetch: fakeFetch(() => json({ _tag: "ConnectDisabledError" }, 403)),
      token: TOKEN,
    }).catch((failure: unknown) => failure);

    expect(error).toStrictEqual(
      new JoinRequestError({ status: 403, failure: { _tag: "ConnectDisabledError" } }),
    );
  });
});
