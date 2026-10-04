import type { ViewConversationPage } from "@reintersect/connect-svelte/types";
import type { InfiniteData } from "@tanstack/svelte-query";
import type { Mock } from "vitest";
import type { PageLoad } from "./$types";
import { viewerCircleQuery, viewerConversationsQuery } from "@reintersect/connect-svelte/queries";
import { QueryClient } from "@tanstack/svelte-query";
import { describe, expect, it, vi } from "vitest";
import { SHARED_STATUS_HEADER } from "$lib/constants";
import {
  CONNECT_FIXTURE_IDS,
  circleWire,
  conversationPageWire,
} from "$lib/server/connectOgWireFixture";
import { backendUrlFor } from "$lib/serviceOrigins";
import { config, load } from "./+page";

type LoadEvent = Parameters<PageLoad>[0];

type FakeFetch = Mock<(input: RequestInfo | URL) => Promise<Response>>;

const { connectionId, key, rotatedKey } = CONNECT_FIXTURE_IDS;

const PAGE_URL = new URL(`https://shared.reintersect.test/connect/${connectionId}/${key}`);

const BACKEND_URL = backendUrlFor(PAGE_URL);

const VIEW_PATH = new URL(`${BACKEND_URL}/connect/view/${connectionId}/${key}`).pathname;

const NO_STORE = { "cache-control": "private, no-store" };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const requestUrl = (input: RequestInfo | URL) =>
  new URL(input instanceof Request ? input.url : input);

const answering = (respond: (url: URL) => Response): FakeFetch =>
  vi.fn((input: RequestInfo | URL) => Promise.resolve(respond(requestUrl(input))));

const healthy = (url: URL) => {
  if (url.pathname === `${VIEW_PATH}/circle`) return json(circleWire());
  if (url.pathname === `${VIEW_PATH}/conversations`) return json(conversationPageWire());

  return new Response(null, { status: 404 });
};

const loadIndex = async (fetch: FakeFetch, viewKey: string = key) => {
  const queryClient = new QueryClient();
  const setHeaders = vi.fn();
  const result = await load({
    fetch,
    parent: () => Promise.resolve({ queryClient }),
    params: { connectionId, key: viewKey },
    url: new URL(`https://shared.reintersect.test/connect/${connectionId}/${viewKey}`),
    setHeaders,
  } as unknown as LoadEvent);

  return { queryClient, setHeaders, result };
};

const requested = (fetch: FakeFetch) =>
  fetch.mock.calls.map(([input]) => {
    const url = requestUrl(input);

    return `${url.pathname}${url.search}`;
  });

const ENDPOINT = { backendUrl: BACKEND_URL, fetch: globalThis.fetch, connectionId, key };

describe("the Connect circle index's universal load", () => {
  it("never lets Vercel cache the page, since the key is a bearer secret", () => {
    expect(config).toEqual({ isr: false });
  });

  it("prefetches the circle and the newest conversations, and nothing else", async () => {
    const fetch = answering(healthy);
    const { queryClient, setHeaders } = await loadIndex(fetch);

    expect(requested(fetch).sort()).toEqual([
      `${VIEW_PATH}/circle`,
      `${VIEW_PATH}/conversations?limit=25`,
    ]);
    expect(queryClient.getQueryData(viewerCircleQuery(ENDPOINT).queryKey)).toEqual(circleWire());
    expect(
      queryClient.getQueryData<InfiniteData<ViewConversationPage>>(
        viewerConversationsQuery({ ...ENDPOINT, around: null }).queryKey,
      )?.pages,
    ).toEqual([conversationPageWire()]);
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith(NO_STORE);
  });

  it("hands the page the backend it fetched from and the link, never a fetched body", async () => {
    const { result } = await loadIndex(answering(healthy));

    expect(result).toEqual({ backendUrl: BACKEND_URL, connectionId, key });
  });

  it("answers a real 404 for a rotated key", async () => {
    const fetch = answering(() => json({ _tag: "ConnectLinkInvalidError" }, 404));
    const { setHeaders } = await loadIndex(fetch, rotatedKey);

    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
      ...NO_STORE,
      [SHARED_STATUS_HEADER]: "404",
    });
  });

  it.each([429, 500, 503])(
    "answers 503 when the backend answers %i, without retrying on the server",
    async (status) => {
      const fetch = answering(() => new Response(null, { status }));
      const { setHeaders } = await loadIndex(fetch);

      expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
        ...NO_STORE,
        [SHARED_STATUS_HEADER]: "503",
      });
      expect(fetch).toHaveBeenCalledTimes(2);
    },
  );

  it("answers 503 when the backend can't be reached", async () => {
    const fetch: FakeFetch = vi.fn(() => Promise.reject(new TypeError("fetch failed")));
    const { setHeaders } = await loadIndex(fetch);

    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
      ...NO_STORE,
      [SHARED_STATUS_HEADER]: "503",
    });
  });

  it("answers 503 when only the conversations fail, keeping the circle for the page", async () => {
    const fetch = answering((url) =>
      url.pathname.endsWith("/circle") ? json(circleWire()) : new Response(null, { status: 502 }),
    );
    const { queryClient, setHeaders } = await loadIndex(fetch);

    expect(queryClient.getQueryData(viewerCircleQuery(ENDPOINT).queryKey)).toEqual(circleWire());
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
      ...NO_STORE,
      [SHARED_STATUS_HEADER]: "503",
    });
  });
});
