import type { Mock } from "vitest";
import type { PageLoad } from "./$types";
import {
  viewerCircleQuery,
  viewerConversationsQuery,
  viewerGateQuery,
} from "@reintersect/connect-svelte/queries";
import { QueryClient } from "@tanstack/svelte-query";
import { describe, expect, it, vi } from "vitest";
import {
  CONNECT_FIXTURE_IDS,
  circleWire,
  conversationPageWire,
  gateWire,
} from "$lib/server/connectOgWireFixture";
import { backendUrlFor } from "$lib/serviceOrigins";
import { config, load } from "./+page";

type LoadEvent = Parameters<PageLoad>[0];

type FakeFetch = Mock<(input: RequestInfo | URL) => Promise<Response>>;

const { connectionId, key } = CONNECT_FIXTURE_IDS;

const VIEW_URL = `https://shared.reintersect.test/connect/${connectionId}/${key}`;

const PAGE_URL = new URL(`${VIEW_URL}/conversations`);

const API_URL = `${VIEW_URL}/api`;

const VIEW_PATH = new URL(API_URL).pathname;

const NO_STORE = { "cache-control": "private, no-store" };

const ENDPOINT = { apiUrl: API_URL, fetch: globalThis.fetch, connectionId, key };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const requestUrl = (input: RequestInfo | URL) =>
  new URL(input instanceof Request ? input.url : input);

const answering = (respond: (url: URL) => Response): FakeFetch =>
  vi.fn((input: RequestInfo | URL) => Promise.resolve(respond(requestUrl(input))));

const serving = (circle: unknown) => (url: URL) => {
  if (url.pathname === `${VIEW_PATH}/circle`) return json(circle);
  if (url.pathname === `${VIEW_PATH}/conversations`) return json(conversationPageWire());

  return new Response(null, { status: 404 });
};

const signedOut = (url: URL) =>
  url.pathname === `${VIEW_PATH}/gate`
    ? json(gateWire())
    : json({ _tag: "ConnectViewSignInRequiredError" }, 401);

const loadConversations = (fetch: FakeFetch) => {
  const queryClient = new QueryClient();
  const setHeaders = vi.fn();
  const loaded = Promise.resolve(
    load({
      fetch,
      parent: () => Promise.resolve({ queryClient }),
      params: { connectionId, key },
      url: PAGE_URL,
      setHeaders,
    } as unknown as LoadEvent),
  );

  return { queryClient, setHeaders, loaded };
};

const requested = (fetch: FakeFetch) =>
  fetch.mock.calls
    .map(([input]) => {
      const url = requestUrl(input);

      return `${url.pathname}${url.search}`;
    })
    .sort();

describe("the Conversations tab's universal load", () => {
  it("never lets Vercel cache the page, since the key is a bearer secret", () => {
    expect(config).toEqual({ isr: false });
  });

  it("prefetches a chat circle and its newest conversations, and nothing else", async () => {
    const fetch = answering(serving({ ...circleWire(), surface: "chat" }));
    const { queryClient, setHeaders, loaded } = loadConversations(fetch);

    await expect(loaded).resolves.toEqual({
      apiUrl: API_URL,
      backendUrl: backendUrlFor(PAGE_URL),
      connectionId,
      key,
      viewerContent: true,
    });
    expect(requested(fetch)).toEqual([
      `${VIEW_PATH}/circle`,
      `${VIEW_PATH}/conversations?limit=25`,
    ]);
    expect(
      queryClient.getQueryData(viewerConversationsQuery({ ...ENDPOINT, around: null }).queryKey),
    ).toMatchObject({ pages: [conversationPageWire()] });
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith(NO_STORE);
  });

  it("sends a conversations circle back to its own address, where the list already is", async () => {
    const { setHeaders, loaded } = loadConversations(answering(serving(circleWire())));

    await expect(loaded).rejects.toMatchObject({
      status: 307,
      location: `/connect/${connectionId}/${key}`,
    });
    expect(setHeaders).not.toHaveBeenCalled();
  });

  it("loads the sign-in gate instead of redirecting when the circle can't be read yet", async () => {
    const fetch = answering(signedOut);
    const { queryClient, loaded } = loadConversations(fetch);

    await expect(loaded).resolves.toMatchObject({ viewerContent: false });
    expect(queryClient.getQueryData(viewerCircleQuery(ENDPOINT).queryKey)).toBeUndefined();
    expect(queryClient.getQueryData(viewerGateQuery(ENDPOINT).queryKey)).toEqual(gateWire());
  });
});
