import type { ViewerSurface } from "./viewerCallWire";
import { QueryClient } from "@tanstack/svelte-query";
import { describe, expect, it, vi } from "vitest";
import { prefetchViewerCall, viewerCallQueryKey, viewerCallQueryOptions } from "./viewerCallQuery";

const ORIGIN = "https://shared.reintersect.com";

const TOKEN = "rcp4k2m9x7sharedrcp4k2m9x7sharedrcp4k2m9x7s";

const VIEWER_KEY = viewerCallQueryKey({ surface: "recap", token: TOKEN });

const MEMBER = {
  member: true,
  url: "https://app.reintersect.com/circles/launch/conversation/post-1/call/call-1/summary?source=share",
  circle: { name: "Launch crew", emoji: "🚀" },
  workspace: null,
};

const answering = (response: () => Response) =>
  vi.fn<typeof fetch>(
    Object.assign(() => Promise.resolve(response()), { preconnect: globalThis.fetch.preconnect }),
  );

const fetchViewerCall = (fetch: ReturnType<typeof answering>, surface: ViewerSurface = "recap") =>
  new QueryClient().fetchQuery(
    viewerCallQueryOptions({ origin: ORIGIN, surface, token: TOKEN, fetch }),
  );

describe("viewer call query", () => {
  it.each(["recap", "rsvp"] as const)(
    "asks the share app's own %s endpoint, never the backend",
    async (surface) => {
      const fetch = answering(() => Response.json(MEMBER));

      await expect(fetchViewerCall(fetch, surface)).resolves.toEqual(MEMBER);
      expect(fetch).toHaveBeenCalledOnce();
      expect(String(fetch.mock.calls[0]?.[0])).toBe(`${ORIGIN}/api/viewer/${surface}/${TOKEN}`);
    },
  );

  it("reads a guest or non-member answer", async () => {
    await expect(
      fetchViewerCall(answering(() => Response.json({ member: false }))),
    ).resolves.toEqual({ member: false });
  });

  it("fails once, without retrying, when the endpoint fails", async () => {
    const fetch = answering(() => new Response(null, { status: 500 }));

    await expect(fetchViewerCall(fetch)).rejects.toBeDefined();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("starts the check before anything subscribes, and the page's query reuses it", async () => {
    const fetch = answering(() => Response.json(MEMBER));
    const queryClient = new QueryClient();
    const query = viewerCallQueryOptions({ origin: ORIGIN, surface: "recap", token: TOKEN, fetch });

    prefetchViewerCall({ queryClient, query });

    expect(queryClient.getQueryState(VIEWER_KEY)?.fetchStatus).toBe("fetching");
    await expect(queryClient.fetchQuery(query)).resolves.toEqual(MEMBER);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it.each([
    ["the client runs no queries, like the server render", { enabled: false }, {}],
    ["the member hid the pill earlier in this session", {}, { enabled: false }],
  ] as const)("never starts the check when %s", (_case, clientQueries, overrides) => {
    const fetch = answering(() => Response.json(MEMBER));
    const queryClient = new QueryClient({ defaultOptions: { queries: clientQueries } });
    const query = viewerCallQueryOptions({ origin: ORIGIN, surface: "recap", token: TOKEN, fetch });

    prefetchViewerCall({ queryClient, query: { ...query, ...overrides } });

    expect(queryClient.getQueryState(VIEWER_KEY)).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("fails on an answer it can't trust", async () => {
    await expect(
      fetchViewerCall(answering(() => Response.json({ ...MEMBER, url: "javascript:alert(1)" }))),
    ).rejects.toBeDefined();
    await expect(
      fetchViewerCall(answering(() => Response.json({ member: true }))),
    ).rejects.toBeDefined();
  });
});
