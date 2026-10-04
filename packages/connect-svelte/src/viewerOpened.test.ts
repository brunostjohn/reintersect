import { afterEach, describe, expect, it, vi } from "vitest";
import { recordViewerOpen } from "./viewerOpened";

const BACKEND = "https://api.test/__api";

const LINK = { connectionId: "conn_story", key: "key/with space" };

const answering = (response: () => Promise<Response>) =>
  vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => response());

const noContent = () => Promise.resolve(new Response(null, { status: 204 }));

const sent = async (fetch: ReturnType<typeof answering>) => {
  const call = fetch.mock.lastCall;
  if (call === undefined) throw new Error("no request was sent");

  const request = new Request(...call);

  return {
    method: request.method,
    url: new URL(request.url),
    contentType: request.headers.get("content-type"),
    body: await request.json(),
  };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("recordViewerOpen", () => {
  it("posts a circle view to the link's keyed opened route", async () => {
    const fetch = answering(noContent);

    await expect(
      recordViewerOpen({ backendUrl: BACKEND, fetch, link: LINK, kind: "circle" }),
    ).resolves.toBeUndefined();

    const request = await sent(fetch);

    expect(request.method).toBe("POST");
    expect(request.url.pathname).toBe("/__api/connect/view/conn_story/key%2Fwith%20space/opened");
    expect(request.contentType).toContain("application/json");
    expect(request.body).toStrictEqual({ kind: "circle" });
  });

  it("names the conversation a conversation view opened", async () => {
    const fetch = answering(noContent);

    await recordViewerOpen({
      backendUrl: BACKEND,
      fetch,
      link: LINK,
      kind: "conversation",
      postId: "post_1",
    });

    expect((await sent(fetch)).body).toStrictEqual({ kind: "conversation", postId: "post_1" });
  });

  it("swallows a refused beacon without retrying it", async () => {
    const fetch = answering(() => Promise.resolve(new Response(null, { status: 429 })));

    await expect(
      recordViewerOpen({ backendUrl: BACKEND, fetch, link: LINK, kind: "circle" }),
    ).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("swallows a network failure without retrying it", async () => {
    const fetch = answering(() => Promise.reject(new TypeError("Failed to fetch")));

    await expect(
      recordViewerOpen({ backendUrl: BACKEND, fetch, link: LINK, kind: "circle" }),
    ).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
