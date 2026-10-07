import type { Mock } from "vitest";
import type { PageLoad } from "./$types";
import { JoinInviteState, joinInviteQuery } from "@reintersect/connect-svelte/join";
import { QueryClient } from "@tanstack/svelte-query";
import { describe, expect, it, vi } from "vitest";
import { SHARED_STATUS_HEADER } from "$lib/constants";
import { backendUrlFor } from "$lib/serviceOrigins";
import { config, load } from "./+page";

type LoadEvent = Parameters<PageLoad>[0];

const TOKEN = "cjoin4k2m9x7invitetoken";

const PAGE_URL = new URL(`https://shared.reintersect.test/connect/join/${TOKEN}`);

const INVITE_URL = `${backendUrlFor(PAGE_URL)}/connect/invite/${TOKEN}`;

const NO_STORE = { "cache-control": "private, no-store" };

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

type FakeFetch = Mock<(input: RequestInfo | URL) => Promise<Response>>;

const fakeFetch = (respond: () => Response = () => json(OPEN_WIRE)): FakeFetch =>
  vi.fn((input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);

    return Promise.resolve(url === INVITE_URL ? respond() : new Response(null, { status: 404 }));
  });

const loadJoin = async (fetch: FakeFetch, search = "") => {
  const queryClient = new QueryClient();
  const setHeaders = vi.fn();
  const result = await load({
    fetch,
    parent: () => Promise.resolve({ queryClient }),
    params: { token: TOKEN },
    url: new URL(`${PAGE_URL}${search}`),
    setHeaders,
  } as unknown as LoadEvent);

  return { queryClient, setHeaders, result };
};

const requested = (fetch: FakeFetch) => fetch.mock.calls.map(([input]) => String(input));

const cachedInvite = (queryClient: QueryClient) =>
  queryClient.getQueryData(
    joinInviteQuery({ backendUrl: backendUrlFor(PAGE_URL), fetch, token: TOKEN }).queryKey,
  );

describe("the join landing's universal load", () => {
  it("is never cached by ISR", () => {
    expect(config).toStrictEqual({ isr: false });
  });

  it("loads the invite into the cache once and answers 200, never stored", async () => {
    const fetch = fakeFetch();
    const { queryClient, setHeaders, result } = await loadJoin(fetch);

    expect(requested(fetch)).toEqual([INVITE_URL]);
    expect(cachedInvite(queryClient)).toMatchObject({
      _tag: "Open",
      invite: { ...PARTIES, circleName: "Launch partners", circleEmoji: "🚀" },
    });
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith(NO_STORE);
    expect(result).toEqual({
      backendUrl: backendUrlFor(PAGE_URL),
      token: TOKEN,
      slackOutcome: null,
      discordOutcome: null,
    });
  });

  it.each(["expired", "consumed", "revoked"] as const)(
    "answers 410 for a %s invite and keeps its parties for the page",
    async (reason) => {
      const { queryClient, setHeaders } = await loadJoin(
        fakeFetch(() => json({ _tag: "closed", reason, ...PARTIES })),
      );

      expect(cachedInvite(queryClient)).toStrictEqual(
        JoinInviteState.Closed({ reason, parties: PARTIES }),
      );
      expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
        ...NO_STORE,
        [SHARED_STATUS_HEADER]: "410",
      });
    },
  );

  it("answers 404 for an unknown token", async () => {
    const { queryClient, setHeaders } = await loadJoin(
      fakeFetch(() => json({ _tag: "ConnectInviteInvalidError", reason: "unknown" }, 404)),
    );

    expect(cachedInvite(queryClient)).toStrictEqual(JoinInviteState.Unknown());
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
      ...NO_STORE,
      [SHARED_STATUS_HEADER]: "404",
    });
  });

  it.each([429, 500, 503])("answers 503 when the backend answers %i", async (status) => {
    const { setHeaders } = await loadJoin(fakeFetch(() => new Response(null, { status })));

    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
      ...NO_STORE,
      [SHARED_STATUS_HEADER]: "503",
    });
  });

  it.each(["denied", "failed", "expired"] as const)(
    "passes the backend's ?slack=%s outcome to the page",
    async (outcome) => {
      const { result } = await loadJoin(fakeFetch(), `?slack=${outcome}`);

      expect(result).toMatchObject({ slackOutcome: outcome });
    },
  );

  it("ignores a ?slack= value the backend never sends", async () => {
    const { result } = await loadJoin(fakeFetch(), "?slack=granted");

    expect(result).toMatchObject({ slackOutcome: null });
  });

  it.each(["denied", "failed"] as const)(
    "passes the backend's ?discord=%s outcome to the page",
    async (outcome) => {
      const { result } = await loadJoin(fakeFetch(), `?discord=${outcome}`);

      expect(result).toMatchObject({ slackOutcome: null, discordOutcome: outcome });
    },
  );

  it("ignores a ?discord= value the backend never sends", async () => {
    const { result } = await loadJoin(fakeFetch(), "?discord=granted");

    expect(result).toMatchObject({ discordOutcome: null });
  });
});
