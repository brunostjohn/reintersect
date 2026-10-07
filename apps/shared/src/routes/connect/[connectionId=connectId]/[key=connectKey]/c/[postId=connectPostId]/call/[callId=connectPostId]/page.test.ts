import type { Mock } from "vitest";
import type { PageLoad } from "./$types";
import { viewerCallRecapQuery, viewerGateQuery } from "@reintersect/connect-svelte/queries";
import { QueryClient } from "@tanstack/svelte-query";
import { describe, expect, it, vi } from "vitest";
import { SHARED_STATUS_HEADER } from "$lib/constants";
import { CONNECT_FIXTURE_IDS, callRecapWire, gateWire } from "$lib/server/connectOgWireFixture";
import { config, load } from "./+page";

type LoadEvent = Parameters<PageLoad>[0];

type FakeFetch = Mock<(input: RequestInfo | URL) => Promise<Response>>;

const { connectionId, key, rotatedKey, postId, callId, missingCallId } = CONNECT_FIXTURE_IDS;

const PAGE_ORIGIN = "https://shared.reintersect.test";

const API_URL = `${PAGE_ORIGIN}/connect/${connectionId}/${key}/api`;

const VIEW_PATH = new URL(API_URL).pathname;

const SERVER_DATA = { imagesOrigin: "https://apollo.cdn.test" };

const NO_STORE = { "cache-control": "private, no-store" };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const requestUrl = (input: RequestInfo | URL) =>
  new URL(input instanceof Request ? input.url : input);

const answering = (respond: (url: URL) => Response): FakeFetch =>
  vi.fn((input: RequestInfo | URL) => Promise.resolve(respond(requestUrl(input))));

const healthy = (url: URL) =>
  url.pathname === `${VIEW_PATH}/conversations/${postId}/calls/${callId}`
    ? json(callRecapWire())
    : json({ _tag: "NotFoundError", message: "Call not found" }, 404);

interface LoadCallOptions {
  readonly call?: string;
  readonly viewKey?: string;
}

const loadCall = async (
  fetch: FakeFetch,
  { call = callId, viewKey = key }: LoadCallOptions = {},
) => {
  const queryClient = new QueryClient();
  const setHeaders = vi.fn();
  const result = await load({
    data: SERVER_DATA,
    fetch,
    parent: () => Promise.resolve({ queryClient }),
    params: { connectionId, key: viewKey, postId, callId: call },
    url: new URL(`${PAGE_ORIGIN}/connect/${connectionId}/${viewKey}/c/${postId}/call/${call}`),
    setHeaders,
  } as unknown as LoadEvent);

  return { queryClient, setHeaders, result };
};

const requested = (fetch: FakeFetch) =>
  fetch.mock.calls.map(([input]) => {
    const url = requestUrl(input);

    return `${url.pathname}${url.search}`;
  });

describe("the Connect call summary's universal load", () => {
  it("never lets Vercel cache the page, since the key is a bearer secret", () => {
    expect(config).toEqual({ isr: false });
  });

  it("prefetches the summary-only recap, so the server renders it and hydration reuses it", async () => {
    const fetch = answering(healthy);
    const { queryClient, setHeaders, result } = await loadCall(fetch);
    const recap = viewerCallRecapQuery({
      apiUrl: API_URL,
      fetch: globalThis.fetch,
      connectionId,
      key,
      postId,
      callId,
    });

    expect(requested(fetch)).toEqual([`${VIEW_PATH}/conversations/${postId}/calls/${callId}`]);
    expect(queryClient.getQueryData(recap.queryKey)).toEqual(callRecapWire());
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith(NO_STORE);
    expect(result).toEqual({
      ...SERVER_DATA,
      apiUrl: API_URL,
      connectionId,
      key,
      postId,
      callId,
    });
  });

  it("loads the sign-in gate instead of the recap when the reader has no session", async () => {
    const fetch = answering((url) =>
      url.pathname === `${VIEW_PATH}/gate`
        ? json(gateWire())
        : json({ _tag: "ConnectViewSignInRequiredError" }, 401),
    );
    const { queryClient, setHeaders } = await loadCall(fetch);
    const gate = viewerGateQuery({ apiUrl: API_URL, fetch: globalThis.fetch, connectionId, key });

    expect(requested(fetch)).toEqual([
      `${VIEW_PATH}/conversations/${postId}/calls/${callId}`,
      `${VIEW_PATH}/gate?purpose=page`,
    ]);
    expect(queryClient.getQueryData(gate.queryKey)).toEqual(gateWire());
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith(NO_STORE);
  });

  it("answers a real 404 for a call this link doesn't share", async () => {
    const { setHeaders } = await loadCall(answering(healthy), { call: missingCallId });

    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
      ...NO_STORE,
      [SHARED_STATUS_HEADER]: "404",
    });
  });

  it("answers a real 404 for a rotated key", async () => {
    const { setHeaders } = await loadCall(
      answering(() => json({ _tag: "ConnectLinkInvalidError" }, 404)),
      { viewKey: rotatedKey },
    );

    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
      ...NO_STORE,
      [SHARED_STATUS_HEADER]: "404",
    });
  });

  it("answers 503 when the backend fails, without retrying on the server", async () => {
    const fetch = answering(() => new Response(null, { status: 502 }));
    const { setHeaders } = await loadCall(fetch);

    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
      ...NO_STORE,
      [SHARED_STATUS_HEADER]: "503",
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
