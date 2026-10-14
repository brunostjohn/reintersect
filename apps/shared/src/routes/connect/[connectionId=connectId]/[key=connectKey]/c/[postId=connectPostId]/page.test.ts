import type { ViewChatPage, ViewReplyPage } from "@reintersect/connect-svelte/types";
import type { InfiniteData } from "@tanstack/svelte-query";
import type { Mock } from "vitest";
import type { PageLoad } from "./$types";
import {
  viewerChatQuery,
  viewerCircleQuery,
  viewerConversationQuery,
  viewerGateQuery,
  viewerRepliesQuery,
} from "@reintersect/connect-svelte/queries";
import { QueryClient } from "@tanstack/svelte-query";
import { describe, expect, it, vi } from "vitest";
import { SHARED_STATUS_HEADER } from "$lib/constants";
import {
  CONNECT_FIXTURE_IDS,
  circleWire,
  conversationWire,
  EMPTY_RESOURCES_WIRE,
  gateWire,
  replyPageWire,
} from "$lib/server/connectOgWireFixture";
import { backendUrlFor } from "$lib/serviceOrigins";
import { config, load } from "./+page";

type LoadEvent = Parameters<PageLoad>[0];

type FakeFetch = Mock<(input: RequestInfo | URL) => Promise<Response>>;

const { connectionId, key, rotatedKey, postId, missingPostId, replyId } = CONNECT_FIXTURE_IDS;

const PAGE_ORIGIN = "https://shared.reintersect.test";

const BACKEND_URL = backendUrlFor(new URL(PAGE_ORIGIN));

const API_URL = `${PAGE_ORIGIN}/connect/${connectionId}/${key}/api`;

const VIEW_PATH = new URL(API_URL).pathname;

const NO_STORE = { "cache-control": "private, no-store" };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const requestUrl = (input: RequestInfo | URL) =>
  new URL(input instanceof Request ? input.url : input);

const answering = (respond: (url: URL) => Response): FakeFetch =>
  vi.fn((input: RequestInfo | URL) => Promise.resolve(respond(requestUrl(input))));

const replyWindow = (url: URL) => {
  const around = url.searchParams.get("around");

  return json(
    around === null ? { ...replyPageWire(replyId), anchorId: null } : replyPageWire(around),
  );
};

const healthy = (url: URL) => {
  if (url.pathname === `${VIEW_PATH}/circle`) return json(circleWire());
  if (url.pathname === `${VIEW_PATH}/conversations/${postId}`) return json(conversationWire());
  if (url.pathname === `${VIEW_PATH}/conversations/${postId}/replies`) return replyWindow(url);

  return json({ _tag: "NotFoundError", message: "Conversation not found" }, 404);
};

const readCircle = () => ({ ...circleWire(), surface: "conversations" });

const readConversation = () => ({ ...conversationWire(), fromChat: false });

interface LoadConversationOptions {
  readonly search?: string;
  readonly post?: string;
  readonly viewKey?: string;
}

const loadConversation = async (
  fetch: FakeFetch,
  { search = "", post = postId, viewKey = key }: LoadConversationOptions = {},
) => {
  const queryClient = new QueryClient();
  const setHeaders = vi.fn();
  const result = await load({
    fetch,
    parent: () => Promise.resolve({ queryClient }),
    params: { connectionId, key: viewKey, postId: post },
    url: new URL(`${PAGE_ORIGIN}/connect/${connectionId}/${viewKey}/c/${post}${search}`),
    setHeaders,
  } as unknown as LoadEvent);

  return { queryClient, setHeaders, result };
};

const requested = (fetch: FakeFetch) =>
  fetch.mock.calls
    .map(([input]) => {
      const url = requestUrl(input);

      return `${url.pathname}${url.search}`;
    })
    .sort();

const ENDPOINT = { apiUrl: API_URL, fetch: globalThis.fetch, connectionId, key };

const cachedReplies = (queryClient: QueryClient, around: string | null) =>
  queryClient.getQueryData<InfiniteData<ViewReplyPage>>(
    viewerRepliesQuery({ ...ENDPOINT, postId, around }).queryKey,
  )?.pages;

describe("the Connect conversation's universal load", () => {
  it("never lets Vercel cache the page, since the key is a bearer secret", () => {
    expect(config).toEqual({ isr: false });
  });

  it("prefetches the circle, the conversation and its first reply window", async () => {
    const fetch = answering(healthy);
    const { queryClient, setHeaders, result } = await loadConversation(fetch);

    expect(requested(fetch)).toEqual([
      `${VIEW_PATH}/circle`,
      `${VIEW_PATH}/conversations/${postId}`,
      `${VIEW_PATH}/conversations/${postId}/replies?limit=50`,
    ]);
    expect(queryClient.getQueryData(viewerCircleQuery(ENDPOINT).queryKey)).toEqual(readCircle());
    expect(
      queryClient.getQueryData(viewerConversationQuery({ ...ENDPOINT, postId }).queryKey),
    ).toEqual(readConversation());
    expect(cachedReplies(queryClient, null)).toHaveLength(1);
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith(NO_STORE);
    expect(result).toEqual({
      apiUrl: API_URL,
      backendUrl: BACKEND_URL,
      connectionId,
      key,
      postId,
      replyId: null,
      viewerContent: true,
    });
  });

  it("threads a reply permalink into the window around that reply", async () => {
    const fetch = answering(healthy);
    const { queryClient, result } = await loadConversation(fetch, {
      search: `?reply=${replyId}`,
    });

    expect(requested(fetch)).toContain(
      `${VIEW_PATH}/conversations/${postId}/replies?around=${replyId}&limit=50`,
    );
    expect(cachedReplies(queryClient, replyId)).toEqual([replyPageWire(replyId)]);
    expect(result).toMatchObject({ replyId });
  });

  it.each(["a b", "a".repeat(257), "reply.1", ""])(
    "ignores a malformed reply permalink %j and opens the first window",
    async (reply) => {
      const fetch = answering(healthy);
      const { result } = await loadConversation(fetch, {
        search: `?${new URLSearchParams({ reply })}`,
      });

      expect(requested(fetch)).toContain(`${VIEW_PATH}/conversations/${postId}/replies?limit=50`);
      expect(result).toMatchObject({ replyId: null });
    },
  );

  it("loads the gate when a reader who left the channel opens a conversation", async () => {
    const fetch = answering((url) =>
      url.pathname === `${VIEW_PATH}/gate`
        ? json(gateWire())
        : json({ _tag: "ConnectViewNotOnRosterError", displayName: "Aaron Boodman" }, 403),
    );
    const { queryClient, result, setHeaders } = await loadConversation(fetch);

    expect(requested(fetch)).toContain(`${VIEW_PATH}/gate?purpose=page`);
    expect(queryClient.getQueryData(viewerGateQuery(ENDPOINT).queryKey)).toEqual(gateWire());
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith(NO_STORE);
    expect(result).toMatchObject({ viewerContent: false });
  });

  it("answers a real 404 for a conversation this link doesn't share", async () => {
    const { setHeaders } = await loadConversation(answering(healthy), { post: missingPostId });

    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
      ...NO_STORE,
      [SHARED_STATUS_HEADER]: "404",
    });
  });

  it("answers a real 404 for a rotated key", async () => {
    const { setHeaders } = await loadConversation(
      answering(() => json({ _tag: "ConnectLinkInvalidError" }, 404)),
      { viewKey: rotatedKey },
    );

    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
      ...NO_STORE,
      [SHARED_STATUS_HEADER]: "404",
    });
  });

  it.each([
    ["the circle", `${VIEW_PATH}/circle`],
    ["the first reply window", `${VIEW_PATH}/conversations/${postId}/replies`],
  ])("still answers 200 when only %s fails to load", async (_label, failingPath) => {
    const fetch = answering((url) =>
      url.pathname === failingPath ? new Response(null, { status: 502 }) : healthy(url),
    );
    const { queryClient, setHeaders } = await loadConversation(fetch);

    expect(setHeaders).toHaveBeenCalledExactlyOnceWith(NO_STORE);
    expect(
      queryClient.getQueryData(viewerConversationQuery({ ...ENDPOINT, postId }).queryKey),
    ).toEqual(readConversation());
  });

  it("answers 503 when the backend fails, without retrying on the server", async () => {
    const fetch = answering(() => new Response(null, { status: 502 }));
    const { setHeaders } = await loadConversation(fetch);

    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
      ...NO_STORE,
      [SHARED_STATUS_HEADER]: "503",
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});

const CHAT_WINDOW = {
  items: [],
  previousCursor: null,
  nextCursor: null,
  anchorId: null,
  resources: EMPTY_RESOURCES_WIRE,
};

const fromChat = (url: URL) => {
  if (url.pathname === `${VIEW_PATH}/conversations/${postId}`) {
    return json({ ...conversationWire(), fromChat: true });
  }
  if (url.pathname === `${VIEW_PATH}/chat`) return json(CHAT_WINDOW);

  return healthy(url);
};

describe("a conversation that came out of the chat", () => {
  it("prefetches its messages from the chat once its header says where it came from", async () => {
    const fetch = answering(fromChat);
    const { queryClient, setHeaders, result } = await loadConversation(fetch);

    expect(requested(fetch)).toEqual([
      `${VIEW_PATH}/chat?conversation=${postId}&limit=50`,
      `${VIEW_PATH}/circle`,
      `${VIEW_PATH}/conversations/${postId}`,
      `${VIEW_PATH}/conversations/${postId}/replies?limit=50`,
    ]);
    expect(
      queryClient.getQueryData<InfiniteData<ViewChatPage>>(
        viewerChatQuery({ ...ENDPOINT, around: null, conversation: postId }).queryKey,
      )?.pages,
    ).toEqual([CHAT_WINDOW]);
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith(NO_STORE);
    expect(result).toMatchObject({ postId, replyId: null, viewerContent: true });
  });

  it("asks the chat for nothing when the conversation was written as a conversation", async () => {
    const fetch = answering(healthy);

    await loadConversation(fetch);

    expect(requested(fetch).filter((path) => path.startsWith(`${VIEW_PATH}/chat`))).toEqual([]);
  });
});
