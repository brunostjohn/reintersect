import { guestRecapFixture } from "@reintersect/recap-svelte/fixtures";
import { QueryClient } from "@tanstack/svelte-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ViewerRequestError,
  ViewerTimeoutError,
  viewerQueryFailure,
  viewerSignedInAs,
} from "./viewerFailure";
import {
  viewerCallRecapQuery,
  viewerCircleQuery,
  viewerConversationQuery,
  viewerConversationsQuery,
  viewerGateQuery,
  viewerIndexPaging,
  viewerRepliesQuery,
  viewerReplyPaging,
} from "./viewerQueries";
import { ACTIVE_CIRCLE, CONVERSATION_REPLIES, CONVERSATIONS } from "./viewerStoryFixtures";
import { storyConversationPage, storyReplyPage } from "./viewerStoryPaging";

const API = "https://share.test/connect/conn_story/key_story/api/";

const LINK = { connectionId: "conn_story", key: "key/with space" };

interface StubResponse {
  readonly status: number;
  readonly body: unknown;
}

const stubFetch = (...responses: ReadonlyArray<StubResponse>) => {
  const queue = [...responses];

  return vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => {
    const next = queue.shift() ?? { status: 500, body: null };

    return Promise.resolve(
      new Response(JSON.stringify(next.body), {
        status: next.status,
        headers: { "content-type": "application/json" },
      }),
    );
  });
};

const requestedUrls = (fetch: ReturnType<typeof stubFetch>) =>
  fetch.mock.calls.map(([input]) => new URL(input instanceof Request ? input.url : String(input)));

const client = () => new QueryClient();

afterEach(() => {
  vi.restoreAllMocks();
});

describe("viewerCircleQuery", () => {
  it("reads the circle through the link's viewer API and keeps the wire shape", async () => {
    const fetch = stubFetch({ status: 200, body: ACTIVE_CIRCLE });

    const circle = await client().fetchQuery(viewerCircleQuery({ apiUrl: API, fetch, ...LINK }));

    expect(circle).toEqual(ACTIVE_CIRCLE);
    expect(requestedUrls(fetch).map(({ pathname }) => pathname)).toEqual([
      "/connect/conn_story/key_story/api/circle",
    ]);
  });

  it("fails with the response status and the backend's error tag", async () => {
    const fetch = stubFetch({ status: 404, body: { _tag: "ConnectLinkInvalidError" } });

    const failure = await client()
      .fetchQuery(viewerCircleQuery({ apiUrl: API, fetch, ...LINK }))
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ViewerRequestError);
    expect(failure).toMatchObject({ status: 404, reason: "ConnectLinkInvalidError" });
    expect(viewerQueryFailure(failure)).toBe("invalid");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("keeps a failure without a readable body as a plain status", async () => {
    const fetch = stubFetch({ status: 404, body: "gone" });

    const failure = await client()
      .fetchQuery({ ...viewerCircleQuery({ apiUrl: API, fetch, ...LINK }), retry: false })
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({ status: 404, reason: null });
    expect(viewerQueryFailure(failure)).toBe("failed");
  });
});

describe("viewer sign-in failures", () => {
  it("reports a missing or expired session as the sign-in gate, without a retry", async () => {
    const fetch = stubFetch({ status: 401, body: { _tag: "ConnectViewSignInRequiredError" } });

    const failure = await client()
      .fetchQuery(viewerCircleQuery({ apiUrl: API, fetch, ...LINK }))
      .catch((error: unknown) => error);

    expect(viewerQueryFailure(failure)).toBe("signIn");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("reports someone who left the channel by the name they signed in with", async () => {
    const fetch = stubFetch({
      status: 403,
      body: { _tag: "ConnectViewNotOnRosterError", displayName: "Aaron Boodman" },
    });

    const failure = await client()
      .fetchQuery(viewerCircleQuery({ apiUrl: API, fetch, ...LINK }))
      .catch((error: unknown) => error);

    expect(viewerQueryFailure(failure)).toBe("notMember");
    expect(viewerSignedInAs(failure)).toBe("Aaron Boodman");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("viewerGateQuery", () => {
  it("reads the gate for a page view and keeps the wire shape", async () => {
    const gate = {
      hostWorkspaceName: "Acme",
      hostWorkspaceLogoUrl: null,
      provider: "slack",
      state: "open",
    };
    const fetch = stubFetch({ status: 200, body: gate });

    const data = await client().fetchQuery(viewerGateQuery({ apiUrl: API, fetch, ...LINK }));

    expect(data).toEqual(gate);
    expect(requestedUrls(fetch).map(({ pathname, search }) => `${pathname}${search}`)).toEqual([
      "/connect/conn_story/key_story/api/gate?purpose=page",
    ]);
  });
});

describe("viewer request timeout", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("gives up on a backend that never answers as a failed load, without a retry", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(
      (_input: RequestInfo | URL, _init?: RequestInit) => new Promise<Response>(() => undefined),
    );

    const failure = client()
      .fetchQuery(viewerCircleQuery({ apiUrl: API, fetch, ...LINK }))
      .catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(8000);

    expect(await failure).toBeInstanceOf(ViewerTimeoutError);
    expect(viewerQueryFailure(await failure)).toBe("failed");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("viewerConversationsQuery", () => {
  it("asks for the head window with the index page size", async () => {
    const page = storyConversationPage({ conversations: CONVERSATIONS, param: {} });
    const fetch = stubFetch({ status: 200, body: page });

    const data = await client().fetchInfiniteQuery(
      viewerConversationsQuery({ apiUrl: API, fetch, around: null, ...LINK }),
    );

    expect(data.pages).toEqual([page]);
    expect(requestedUrls(fetch).map(({ search }) => search)).toEqual(["?limit=25"]);
  });

  it("falls back to the head window when the restore anchor is gone", async () => {
    const page = storyConversationPage({ conversations: CONVERSATIONS, param: {} });
    const fetch = stubFetch(
      { status: 404, body: { _tag: "ConnectViewItemNotFoundError", kind: "conversation" } },
      { status: 200, body: page },
    );

    const data = await client().fetchInfiniteQuery(
      viewerConversationsQuery({ apiUrl: API, fetch, around: "post_gone", ...LINK }),
    );

    expect(data.pages).toEqual([page]);
    expect(requestedUrls(fetch).map(({ searchParams }) => searchParams.get("around"))).toEqual([
      "post_gone",
      null,
    ]);
  });
});

describe("viewerRepliesQuery", () => {
  it("opens a permalink window around the reply", async () => {
    const page = storyReplyPage({ rows: CONVERSATION_REPLIES, param: { around: "reply_2" } });
    const fetch = stubFetch({ status: 200, body: page });

    const data = await client().fetchInfiniteQuery(
      viewerRepliesQuery({
        apiUrl: API,
        fetch,
        postId: "post_1",
        around: "reply_2",
        ...LINK,
      }),
    );

    expect(data.pages).toEqual([page]);
    expect(requestedUrls(fetch).map(({ pathname, search }) => `${pathname}${search}`)).toEqual([
      "/connect/conn_story/key_story/api/conversations/post_1/replies?around=reply_2&limit=50",
    ]);
  });

  it("reports a missing conversation instead of retrying it", async () => {
    const fetch = stubFetch({ status: 404, body: { _tag: "NotFoundError", message: "gone" } });

    const failure = await client()
      .fetchInfiniteQuery(
        viewerRepliesQuery({ apiUrl: API, fetch, postId: "post_1", around: null, ...LINK }),
      )
      .catch((error: unknown) => error);

    expect(viewerQueryFailure(failure)).toBe("missing");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("viewerCallRecapQuery", () => {
  const recapQuery = (fetch: ReturnType<typeof stubFetch>) =>
    viewerCallRecapQuery({
      apiUrl: API,
      fetch,
      postId: "post_1",
      callId: "call_1",
      ...LINK,
    });

  it("reads the summary-only recap of a call shared in the conversation", async () => {
    const recap = guestRecapFixture();
    const fetch = stubFetch({ status: 200, body: recap });

    const data = await client().fetchQuery(recapQuery(fetch));

    expect(data).toEqual(recap);
    expect(requestedUrls(fetch).map(({ pathname }) => pathname)).toEqual([
      "/connect/conn_story/key_story/api/conversations/post_1/calls/call_1",
    ]);
  });

  it("reports a call this link doesn't share as missing, without a retry", async () => {
    const fetch = stubFetch({ status: 404, body: { _tag: "NotFoundError", message: "gone" } });

    const failure = await client()
      .fetchQuery(recapQuery(fetch))
      .catch((error: unknown) => error);

    expect(viewerQueryFailure(failure)).toBe("missing");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("viewer query refetching", () => {
  it("never refetches a view because the window regained focus", () => {
    const endpoint = { apiUrl: API, fetch: stubFetch(), ...LINK };

    expect(
      [
        viewerCircleQuery(endpoint),
        viewerConversationsQuery({ ...endpoint, around: null }),
        viewerConversationQuery({ ...endpoint, postId: "post_1" }),
        viewerRepliesQuery({ ...endpoint, postId: "post_1", around: null }),
        viewerCallRecapQuery({ ...endpoint, postId: "post_1", callId: "call_1" }),
      ].map(({ refetchOnWindowFocus }) => refetchOnWindowFocus),
    ).toStrictEqual([false, false, false, false, false]);
  });
});

describe("viewer paging", () => {
  it("pages the index toward older conversations and back toward newer ones", () => {
    const paging = viewerIndexPaging(null);
    const page = storyConversationPage({ conversations: CONVERSATIONS, param: {} });

    expect(paging.initialPageParam).toEqual({});
    expect(paging.getNextPageParam({ ...page, olderCursor: "12.post_3" })).toEqual({
      cursor: "12.post_3",
      direction: "older",
    });
    expect(paging.getPreviousPageParam({ ...page, newerCursor: null })).toBeUndefined();
  });

  it("pages replies forward and backward from a permalink", () => {
    const paging = viewerReplyPaging("reply_2");
    const page = storyReplyPage({ rows: CONVERSATION_REPLIES, param: {} });

    expect(paging.initialPageParam).toEqual({ around: "reply_2" });
    expect(paging.getNextPageParam({ ...page, nextCursor: "c_next" })).toEqual({
      cursor: "c_next",
      direction: "forward",
    });
    expect(paging.getPreviousPageParam({ ...page, previousCursor: "c_prev" })).toEqual({
      cursor: "c_prev",
      direction: "backward",
    });
  });
});
