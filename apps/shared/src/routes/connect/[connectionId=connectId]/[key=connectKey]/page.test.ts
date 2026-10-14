import type { ViewChatPage, ViewConversationPage } from "@reintersect/connect-svelte/types";
import type { InfiniteData } from "@tanstack/svelte-query";
import type { Mock } from "vitest";
import type { PageLoad } from "./$types";
import {
  viewerChatQuery,
  viewerCircleQuery,
  viewerConversationsQuery,
  viewerGateQuery,
} from "@reintersect/connect-svelte/queries";
import { QueryClient } from "@tanstack/svelte-query";
import { describe, expect, it, vi } from "vitest";
import { SHARED_STATUS_HEADER } from "$lib/constants";
import {
  CONNECT_FIXTURE_IDS,
  circleWire,
  conversationPageWire,
  EMPTY_RESOURCES_WIRE,
  gateWire,
  MARA_WIRE,
} from "$lib/server/connectOgWireFixture";
import { backendUrlFor } from "$lib/serviceOrigins";
import { config, load } from "./+page";

type LoadEvent = Parameters<PageLoad>[0];

type FakeFetch = Mock<(input: RequestInfo | URL) => Promise<Response>>;

const { connectionId, key, rotatedKey } = CONNECT_FIXTURE_IDS;

const PAGE_URL = new URL(`https://shared.reintersect.test/connect/${connectionId}/${key}`);

const BACKEND_URL = backendUrlFor(PAGE_URL);

const API_URL = `${PAGE_URL.origin}/connect/${connectionId}/${key}/api`;

const VIEW_PATH = new URL(API_URL).pathname;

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

const ENDPOINT = { apiUrl: API_URL, fetch: globalThis.fetch, connectionId, key };

const readCircle = () => ({ ...circleWire(), surface: "conversations" });

const readConversationPage = () => {
  const page = conversationPageWire();

  return { ...page, items: page.items.map((item) => ({ ...item, fromChat: false })) };
};

const signedOut = (url: URL) =>
  url.pathname === `${VIEW_PATH}/gate`
    ? json(gateWire())
    : json({ _tag: "ConnectViewSignInRequiredError" }, 401);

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
    expect(queryClient.getQueryData(viewerCircleQuery(ENDPOINT).queryKey)).toEqual(readCircle());
    expect(
      queryClient.getQueryData<InfiniteData<ViewConversationPage>>(
        viewerConversationsQuery({ ...ENDPOINT, around: null }).queryKey,
      )?.pages,
    ).toEqual([readConversationPage()]);
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith(NO_STORE);
  });

  it("reads through the same-origin viewer API and hands the page the link, never a body", async () => {
    const { result } = await loadIndex(answering(healthy));

    expect(result).toEqual({
      apiUrl: API_URL,
      backendUrl: BACKEND_URL,
      connectionId,
      key,
      messageId: null,
      viewerContent: true,
      viewerFill: false,
    });
  });

  it("loads the sign-in gate, and answers 200 so link previews still render", async () => {
    const fetch = answering(signedOut);
    const { queryClient, result, setHeaders } = await loadIndex(fetch);

    expect(requested(fetch).sort()).toEqual([
      `${VIEW_PATH}/circle`,
      `${VIEW_PATH}/conversations?limit=25`,
      `${VIEW_PATH}/gate?purpose=page`,
    ]);
    expect(queryClient.getQueryData(viewerGateQuery(ENDPOINT).queryKey)).toEqual(gateWire());
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith(NO_STORE);
    expect(result).toMatchObject({ viewerContent: false });
  });

  it("answers a real 404 for a rotated key", async () => {
    const fetch = answering(() => json({ _tag: "ConnectLinkInvalidError" }, 404));
    const { result, setHeaders } = await loadIndex(fetch, rotatedKey);

    expect(result).toMatchObject({ viewerContent: false });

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

    expect(queryClient.getQueryData(viewerCircleQuery(ENDPOINT).queryKey)).toEqual(readCircle());
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
      ...NO_STORE,
      [SHARED_STATUS_HEADER]: "503",
    });
  });
});

const MESSAGE_ID = "message_1";

const chatPageWire = (anchorId: string | null = null) => ({
  items: [
    {
      kind: "message",
      id: "entry_1",
      createdAt: "2026-09-26T09:12:00.000Z",
      messageId: MESSAGE_ID,
      viewerPath: `/connect/${connectionId}/${key}?message=${MESSAGE_ID}#chat-${MESSAGE_ID}`,
      author: MARA_WIRE,
      content: { type: "doc", content: [] },
      gif: false,
      editedAt: null,
      replyTo: null,
      conversation: null,
      reactions: [],
      fileIds: [],
    },
  ],
  previousCursor: null,
  nextCursor: null,
  anchorId,
  resources: EMPTY_RESOURCES_WIRE,
});

const chatCircleWire = () => ({ ...circleWire(), surface: "chat" });

const chatWindow = (url: URL) => {
  const around = url.searchParams.get("around");

  if (around === null) return json(chatPageWire());

  return around === MESSAGE_ID
    ? json(chatPageWire(around))
    : json({ _tag: "ConnectViewItemNotFoundError", kind: "message" }, 404);
};

const healthyChat = (url: URL) => {
  if (url.pathname === `${VIEW_PATH}/circle`) return json(chatCircleWire());
  if (url.pathname === `${VIEW_PATH}/chat`) return chatWindow(url);

  return new Response(null, { status: 404 });
};

const loadChat = async (fetch: FakeFetch, search = "") => {
  const queryClient = new QueryClient();
  const setHeaders = vi.fn();
  const result = await load({
    fetch,
    parent: () => Promise.resolve({ queryClient }),
    params: { connectionId, key },
    url: new URL(`${PAGE_URL.href}${search}`),
    setHeaders,
  } as unknown as LoadEvent);

  return { queryClient, setHeaders, result };
};

const cachedChat = (queryClient: QueryClient, around: string | null) =>
  queryClient.getQueryData<InfiniteData<ViewChatPage>>(
    viewerChatQuery({ ...ENDPOINT, around, conversation: null }).queryKey,
  )?.pages;

describe("a chat circle's universal load", () => {
  it("prefetches the circle, then the newest chat window, and no conversation list", async () => {
    const fetch = answering(healthyChat);
    const { queryClient, setHeaders, result } = await loadChat(fetch);

    expect(requested(fetch)).toEqual([`${VIEW_PATH}/circle`, `${VIEW_PATH}/chat?limit=50`]);
    expect(cachedChat(queryClient, null)).toEqual([chatPageWire()]);
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith(NO_STORE);
    expect(result).toEqual({
      apiUrl: API_URL,
      backendUrl: BACKEND_URL,
      connectionId,
      key,
      messageId: null,
      viewerContent: true,
      viewerFill: true,
    });
  });

  it("prefetches the window around a linked message alongside the circle", async () => {
    const fetch = answering(healthyChat);
    const { queryClient, result } = await loadChat(fetch, `?message=${MESSAGE_ID}`);

    expect(requested(fetch).sort()).toEqual([
      `${VIEW_PATH}/chat?around=${MESSAGE_ID}&limit=50`,
      `${VIEW_PATH}/circle`,
    ]);
    expect(cachedChat(queryClient, MESSAGE_ID)?.[0]?.anchorId).toBe(MESSAGE_ID);
    expect(result).toMatchObject({ messageId: MESSAGE_ID, viewerFill: true });
  });

  it("opens the newest window, with a 200, when the linked message is gone or hidden", async () => {
    const fetch = answering(healthyChat);
    const { queryClient, setHeaders, result } = await loadChat(fetch, "?message=message_gone");

    expect(requested(fetch).sort()).toEqual([
      `${VIEW_PATH}/chat?around=message_gone&limit=50`,
      `${VIEW_PATH}/chat?limit=50`,
      `${VIEW_PATH}/circle`,
    ]);
    expect(cachedChat(queryClient, "message_gone")).toEqual([chatPageWire()]);
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith(NO_STORE);
    expect(result).toMatchObject({ messageId: "message_gone", viewerContent: true });
  });

  it("ignores a message parameter that is not an id", async () => {
    const fetch = answering(healthyChat);
    const { result } = await loadChat(fetch, "?message=a%20b");

    expect(requested(fetch)).toEqual([`${VIEW_PATH}/circle`, `${VIEW_PATH}/chat?limit=50`]);
    expect(result).toMatchObject({ messageId: null });
  });

  it("answers 503 when only the chat fails, keeping the circle and the full-height page", async () => {
    const fetch = answering((url) =>
      url.pathname.endsWith("/circle")
        ? json(chatCircleWire())
        : new Response(null, { status: 502 }),
    );
    const { queryClient, setHeaders, result } = await loadChat(fetch);

    expect(queryClient.getQueryData(viewerCircleQuery(ENDPOINT).queryKey)).toEqual(
      chatCircleWire(),
    );
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
      ...NO_STORE,
      [SHARED_STATUS_HEADER]: "503",
    });
    expect(result).toMatchObject({ viewerContent: true, viewerFill: true });
  });

  it("shows the chat for a linked message even after the circle stopped being a chat", async () => {
    const fetch = answering((url) =>
      url.pathname === `${VIEW_PATH}/chat` ? chatWindow(url) : healthy(url),
    );
    const { queryClient, result } = await loadChat(fetch, `?message=${MESSAGE_ID}`);

    expect(requested(fetch).sort()).toEqual([
      `${VIEW_PATH}/chat?around=${MESSAGE_ID}&limit=50`,
      `${VIEW_PATH}/circle`,
    ]);
    expect(cachedChat(queryClient, MESSAGE_ID)?.[0]?.anchorId).toBe(MESSAGE_ID);
    expect(result).toMatchObject({ messageId: MESSAGE_ID, viewerContent: true, viewerFill: true });
  });

  it("loads the sign-in gate for a linked message when the circle can't be read yet", async () => {
    const fetch = answering(signedOut);
    const { queryClient, result } = await loadChat(fetch, `?message=${MESSAGE_ID}`);

    expect(queryClient.getQueryData(viewerGateQuery(ENDPOINT).queryKey)).toEqual(gateWire());
    expect(result).toMatchObject({
      messageId: MESSAGE_ID,
      viewerContent: false,
      viewerFill: false,
    });
  });
});
