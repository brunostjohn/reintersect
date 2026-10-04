import type { ConnectCard, ConnectOgState } from "$lib/og/connectTypes";
import type { RecapCard } from "$lib/og/types";
import { Option } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  connectCallOgResponse,
  connectCircleOgResponse,
  connectConversationOgResponse,
  connectInviteOgResponse,
} from "./connectOgResponses";
import {
  CONNECT_FIXTURE_IDS,
  CONNECT_FIXTURE_INVITES,
  fakeConnectBackendFetch,
} from "./connectOgWireFixture";
import { runShared } from "./runtime";

const drawn = vi.hoisted(() => ({
  cards: [] as ConnectCard[],
  states: [] as ConnectOgState[],
}));

const recapCards = vi.hoisted(() => [] as RecapCard[]);

vi.mock("$env/dynamic/private", () => ({ env: { APP_DEPLOYMENT_ENV: "dev" } }));

vi.mock("$env/static/private", () => ({ APP_DEPLOYMENT_ENV: "", CI: "", VERCEL: "" }));

vi.mock("./connectOgRender", async () => {
  const { Effect } = await import("effect");

  return {
    connectCardResponse: (card: ConnectCard) =>
      Effect.sync(() => {
        drawn.cards.push(card);

        return new Response("card");
      }),
    connectRecapCardResponse: (card: RecapCard) =>
      Effect.sync(() => {
        recapCards.push(card);

        return new Response("recap");
      }),
    connectStateResponse: (state: ConnectOgState) =>
      Effect.sync(() => {
        drawn.states.push(state);

        return new Response("state");
      }),
  };
});

const fetchSpy = vi.fn(fakeConnectBackendFetch);

const VIEW = { connectionId: CONNECT_FIXTURE_IDS.connectionId, key: CONNECT_FIXTURE_IDS.key };

const requestedPaths = () =>
  fetchSpy.mock.calls.map(([input]) => {
    const url = new URL(input instanceof Request ? input.url : input);

    return `${url.pathname}${url.search}`;
  });

beforeEach(() => {
  drawn.cards.length = 0;
  drawn.states.length = 0;
  recapCards.length = 0;
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("connectCircleOgResponse", () => {
  it("draws the circle card from the circle alone", async () => {
    await runShared(connectCircleOgResponse(VIEW));

    expect(drawn.cards).toEqual([expect.objectContaining({ title: "🤝 Rocicorp" })]);
    expect(requestedPaths().filter((path) => path.startsWith("/connect/view/"))).toEqual([
      `/connect/view/${VIEW.connectionId}/${VIEW.key}/circle`,
    ]);
  });

  it("draws the link state card for a rotated key", async () => {
    await runShared(connectCircleOgResponse({ ...VIEW, key: CONNECT_FIXTURE_IDS.rotatedKey }));

    expect(drawn).toEqual({ cards: [], states: ["linkInvalid"] });
  });

  it("answers an empty 503 when the backend is down", async () => {
    const response = await runShared(
      connectCircleOgResponse({ ...VIEW, key: CONNECT_FIXTURE_IDS.downKey }),
    );

    expect(response.status).toBe(503);
    expect(await response.arrayBuffer()).toHaveProperty("byteLength", 0);
    expect(drawn).toEqual({ cards: [], states: [] });
  });
});

describe("connectConversationOgResponse", () => {
  const conversation = { ...VIEW, postId: CONNECT_FIXTURE_IDS.postId };

  it("draws the conversation card without asking for replies", async () => {
    await runShared(connectConversationOgResponse({ ...conversation, replyId: Option.none() }));

    expect(drawn.cards).toEqual([
      expect.objectContaining({ title: "Importer rollout: what's left before Thursday?" }),
    ]);
    expect(requestedPaths().some((path) => path.includes("/replies"))).toBe(false);
  });

  it("draws the reply the permalink points at", async () => {
    await runShared(
      connectConversationOgResponse({
        ...conversation,
        replyId: Option.some(CONNECT_FIXTURE_IDS.replyId),
      }),
    );

    expect(drawn.cards).toEqual([
      expect.objectContaining({
        titleSize: "quote",
        author: expect.objectContaining({ name: "Aaron Boodman" }),
      }),
    ]);
    expect(requestedPaths()).toContain(
      `/connect/view/${VIEW.connectionId}/${VIEW.key}/conversations/${CONNECT_FIXTURE_IDS.postId}/replies?around=${CONNECT_FIXTURE_IDS.replyId}&limit=1`,
    );
  });

  it("falls back to the conversation card when the reply isn't there", async () => {
    await runShared(
      connectConversationOgResponse({
        ...conversation,
        replyId: Option.some(CONNECT_FIXTURE_IDS.missingReplyId),
      }),
    );

    expect(drawn.cards).toEqual([
      expect.objectContaining({ titleSize: "headline", context: null }),
    ]);
  });

  it.each([
    {
      name: "a missing conversation",
      postId: CONNECT_FIXTURE_IDS.missingPostId,
      key: VIEW.key,
      state: "conversationMissing",
    },
    {
      name: "a rotated key",
      postId: CONNECT_FIXTURE_IDS.postId,
      key: CONNECT_FIXTURE_IDS.rotatedKey,
      state: "linkInvalid",
    },
  ])("draws a state card for $name", async ({ postId, key, state }) => {
    await runShared(
      connectConversationOgResponse({ ...VIEW, key, postId, replyId: Option.none() }),
    );

    expect(drawn).toEqual({ cards: [], states: [state] });
  });
});

describe("connectCallOgResponse", () => {
  const call = { ...VIEW, postId: CONNECT_FIXTURE_IDS.postId };

  it("draws the recap card from the call's summary alone", async () => {
    await runShared(connectCallOgResponse({ ...call, callId: CONNECT_FIXTURE_IDS.callId }));

    expect(recapCards).toEqual([
      expect.objectContaining({
        title: "Importer launch plan",
        headline: "The importer launches Thursday at ten percent",
        workspaceName: "Acme",
      }),
    ]);
    expect(drawn).toEqual({ cards: [], states: [] });
    expect(requestedPaths().filter((path) => path.startsWith("/connect/view/"))).toEqual([
      `/connect/view/${VIEW.connectionId}/${VIEW.key}/conversations/${call.postId}/calls/${CONNECT_FIXTURE_IDS.callId}`,
    ]);
  });

  it.each([
    {
      name: "a call this link doesn't share",
      callId: CONNECT_FIXTURE_IDS.missingCallId,
      key: VIEW.key,
      state: "callMissing",
    },
    {
      name: "a rotated key",
      callId: CONNECT_FIXTURE_IDS.callId,
      key: CONNECT_FIXTURE_IDS.rotatedKey,
      state: "linkInvalid",
    },
  ])("draws a state card for $name", async ({ callId, key, state }) => {
    await runShared(connectCallOgResponse({ ...call, key, callId }));

    expect(recapCards).toEqual([]);
    expect(drawn).toEqual({ cards: [], states: [state] });
  });

  it("answers an empty 503 when the backend is down", async () => {
    const response = await runShared(
      connectCallOgResponse({
        ...call,
        key: CONNECT_FIXTURE_IDS.downKey,
        callId: CONNECT_FIXTURE_IDS.callId,
      }),
    );

    expect(response.status).toBe(503);
    expect(recapCards).toEqual([]);
  });
});

describe("connectInviteOgResponse", () => {
  it("draws the invite card for an open invite", async () => {
    await runShared(connectInviteOgResponse(CONNECT_FIXTURE_INVITES.open));

    expect(drawn.cards).toEqual([
      expect.objectContaining({ body: "Mara Quinn invited you to connect with this circle" }),
    ]);
  });

  it.each([
    [CONNECT_FIXTURE_INVITES.consumed, "inviteConsumed"],
    [CONNECT_FIXTURE_INVITES.revoked, "inviteRevoked"],
    [CONNECT_FIXTURE_INVITES.expired, "inviteExpired"],
    [CONNECT_FIXTURE_INVITES.unknown, "inviteUnknown"],
  ])("draws a calm state card for %s", async (token, state) => {
    await runShared(connectInviteOgResponse(token));

    expect(drawn).toEqual({ cards: [], states: [state] });
  });

  it("answers an empty 503 when the backend is down", async () => {
    const response = await runShared(connectInviteOgResponse(CONNECT_FIXTURE_INVITES.down));

    expect(response.status).toBe(503);
    expect(drawn).toEqual({ cards: [], states: [] });
  });
});
