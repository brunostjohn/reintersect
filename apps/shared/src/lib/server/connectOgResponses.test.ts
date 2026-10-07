import type { ConnectCard, ConnectOgState } from "$lib/og/connectTypes";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connectInviteOgResponse, connectViewOgResponse } from "./connectOgResponses";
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
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("connectViewOgResponse", () => {
  it("draws the generic card from the gate alone, with no conversation in it", async () => {
    await runShared(connectViewOgResponse(VIEW));

    expect(drawn.cards).toEqual([
      expect.objectContaining({
        header: expect.objectContaining({ label: "Acme" }),
        title: "Sign in with Slack to view",
        body: null,
        facts: [],
      }),
    ]);
    expect(JSON.stringify(drawn.cards)).not.toContain("Importer rollout");
    expect(requestedPaths().filter((path) => path.startsWith("/connect/view/"))).toEqual([
      `/connect/view/${VIEW.connectionId}/${VIEW.key}/gate?purpose=og`,
    ]);
  });

  it("asks the backend for nothing past the link, whatever page the image sits under", async () => {
    const callPage = {
      ...VIEW,
      postId: CONNECT_FIXTURE_IDS.postId,
      callId: CONNECT_FIXTURE_IDS.callId,
    };

    await runShared(connectViewOgResponse(callPage));

    expect(requestedPaths().filter((path) => path.startsWith("/connect/view/"))).toEqual([
      `/connect/view/${VIEW.connectionId}/${VIEW.key}/gate?purpose=og`,
    ]);
  });

  it.each([
    { name: "a rotated key", view: { ...VIEW, key: CONNECT_FIXTURE_IDS.rotatedKey } },
    { name: "an unknown connection", view: { ...VIEW, connectionId: "cmunknown" } },
  ])("draws the link state card for $name", async ({ view }) => {
    await runShared(connectViewOgResponse(view));

    expect(drawn).toEqual({ cards: [], states: ["linkInvalid"] });
  });

  it("answers an empty 503 when the backend is down", async () => {
    const response = await runShared(
      connectViewOgResponse({ ...VIEW, key: CONNECT_FIXTURE_IDS.downKey }),
    );

    expect(response.status).toBe(503);
    expect(await response.arrayBuffer()).toHaveProperty("byteLength", 0);
    expect(drawn).toEqual({ cards: [], states: [] });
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
