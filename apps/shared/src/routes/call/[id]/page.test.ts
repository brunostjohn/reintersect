import type { Mock } from "vitest";
import type { PageLoad } from "./$types";
import { QueryClient } from "@tanstack/svelte-query";
import { describe, expect, it, vi } from "vitest";
import { SHARED_STATUS_HEADER } from "$lib/constants";
import { SharedRecapState } from "$lib/recapChrome";
import { recapChromeQueryKey } from "$lib/recapKeys";
import { recapChromeWire } from "$lib/server/recapWireFixture";
import { backendUrlFor } from "$lib/serviceOrigins";
import { load } from "./+page";

type LoadEvent = Parameters<PageLoad>[0];

const TOKEN = "rcp4k2m9x7shared";

const PAGE_URL = new URL(`https://shared.reintersect.test/call/${TOKEN}`);

const RECAP_URL = `${backendUrlFor(PAGE_URL)}/call-recap/${TOKEN}`;

const SERVER_DATA = {
  shareOrigin: "https://shared.reintersect.test",
  pageUrl: PAGE_URL.toString(),
  imagesOrigin: null,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const unavailable = (reason: "unknown" | "expired" | "notReady") => () =>
  json({ _tag: "CallRecapUnavailableError", reason }, 404);

type FakeFetch = Mock<(input: RequestInfo | URL) => Promise<Response>>;

const fakeFetch = (respond: () => Response = () => json(recapChromeWire())): FakeFetch =>
  vi.fn((input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);

    return Promise.resolve(url === RECAP_URL ? respond() : new Response(null, { status: 404 }));
  });

const loadRecap = async (fetch: FakeFetch, search = "") => {
  const queryClient = new QueryClient();
  const setHeaders = vi.fn();
  const result = await load({
    data: SERVER_DATA,
    fetch,
    parent: () => Promise.resolve({ queryClient }),
    params: { id: TOKEN },
    url: new URL(`${PAGE_URL}${search}`),
    setHeaders,
  } as unknown as LoadEvent);

  return { queryClient, setHeaders, result };
};

const requested = (fetch: FakeFetch) => fetch.mock.calls.map(([input]) => String(input));

const cachedChrome = (queryClient: QueryClient) =>
  queryClient.getQueryData(recapChromeQueryKey(TOKEN));

describe("the recap page's universal load", () => {
  it("loads the chrome and nothing else", async () => {
    const fetch = fakeFetch();
    const { queryClient, setHeaders } = await loadRecap(fetch);

    expect(requested(fetch)).toEqual([RECAP_URL]);
    expect(cachedChrome(queryClient)).toEqual(SharedRecapState.Ready({ recap: recapChromeWire() }));
    expect(setHeaders).not.toHaveBeenCalled();
  });

  it.each(["?segment=5", "?message=chat-1", "?pane=transcript"])(
    "ignores the old list link %s and still loads only the chrome",
    async (search) => {
      const fetch = fakeFetch();

      await loadRecap(fetch, search);

      expect(requested(fetch)).toEqual([RECAP_URL]);
    },
  );

  it("passes the server data through with the backend it fetched from", async () => {
    const { result } = await loadRecap(fakeFetch());

    expect(result).toEqual({ ...SERVER_DATA, backendUrl: backendUrlFor(PAGE_URL) });
  });

  it.each(["unknown", "expired"] as const)(
    "answers a real 404 for a %s token and loads nothing else",
    async (reason) => {
      const fetch = fakeFetch(unavailable(reason));
      const { queryClient, setHeaders } = await loadRecap(fetch);

      expect(cachedChrome(queryClient)).toEqual(SharedRecapState.Missing());
      expect(setHeaders).toHaveBeenCalledExactlyOnceWith({ [SHARED_STATUS_HEADER]: "404" });
      expect(requested(fetch)).toEqual([RECAP_URL]);
    },
  );

  it("caches a recap still being written for the page to render, and answers 503", async () => {
    const { queryClient, setHeaders } = await loadRecap(fakeFetch(unavailable("notReady")));

    expect(cachedChrome(queryClient)).toEqual(SharedRecapState.NotReady());
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({ [SHARED_STATUS_HEADER]: "503" });
  });

  it.each([
    [429, "rateLimited"],
    [503, "upstream"],
  ] as const)("answers 503 when the backend answers %i", async (status, reason) => {
    const { queryClient, setHeaders } = await loadRecap(
      fakeFetch(() => new Response(null, { status })),
    );

    expect(cachedChrome(queryClient)).toEqual(SharedRecapState.Unavailable({ reason }));
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({ [SHARED_STATUS_HEADER]: "503" });
  });

  it("answers 503 when the backend can't be reached", async () => {
    const { queryClient } = await loadRecap(
      vi.fn((_input: RequestInfo | URL) => Promise.reject(new TypeError("fetch failed"))),
    );

    expect(cachedChrome(queryClient)).toEqual(
      SharedRecapState.Unavailable({ reason: "unreachable" }),
    );
  });
});
