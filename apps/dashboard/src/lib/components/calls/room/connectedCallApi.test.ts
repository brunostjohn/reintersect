import { afterEach, describe, expect, it, vi } from "vitest";
import { CallApiError } from "./callApiCodec";
import { createConnectedCallApi } from "./connectedCallApi";

vi.mock("$lib/constants", () => ({ API_URL: "https://api.test" }));

vi.mock("$lib/product", () => ({ productHeaders: () => ({}) }));

vi.mock("$lib/effect", async () => {
  const { FetchHttpClient, HttpApiClient } = await import("@effect/platform");
  const { Api } = await import("@reintersect/backend/client");
  const { Context, Effect } = await import("effect");
  const APIClient = Context.GenericTag<unknown>("APIClient");

  return {
    APIClient,
    ReintersectClientRuntime: {
      runPromise: <A, E>(effect: import("effect").Effect.Effect<A, E, unknown>) =>
        Effect.runPromise(
          effect.pipe(
            Effect.provideServiceEffect(
              APIClient,
              HttpApiClient.make(Api, { baseUrl: "https://api.test" }),
            ),
            Effect.provide(FetchHttpClient.layer),
          ) as import("effect").Effect.Effect<A, E>,
        ),
    },
  };
});

const fetchMock = vi.fn<typeof fetch>();

const CHAT_DOC = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "hi" }] }],
};

const respond = (status: number, body: unknown) =>
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );

const failureOf = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => null,
    (cause: unknown) => cause,
  );

  expect(error).toBeInstanceOf(CallApiError);

  return (error as CallApiError).failure;
};

const requestedUrl = (index = 0) => {
  const [request, init] = fetchMock.mock.calls[index] ?? [];

  return new Request(request as RequestInfo, init).url;
};

vi.stubGlobal("fetch", fetchMock);

afterEach(() => {
  fetchMock.mockReset();
});

describe("createConnectedCallApi", () => {
  it("joins through the mirror's connected path", async () => {
    respond(200, {
      url: "wss://livekit.test",
      token: "token-1",
      identity: "external:actor-1",
      roomName: "room-1",
      participantId: "participant-1",
    });

    await expect(createConnectedCallApi({ mirrorId: "mirror-1" }).join()).resolves.toMatchObject({
      identity: "external:actor-1",
      participantId: "participant-1",
    });
    expect(requestedUrl()).toBe("https://api.test/calls/connected/mirror-1/join");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps a refused join to its closed reason without retrying", async () => {
    respond(409, { _tag: "CallNotJoinableError", callId: "origin-call", reason: "ended" });

    await expect(
      failureOf(createConnectedCallApi({ mirrorId: "mirror-1" }).join()),
    ).resolves.toEqual({ kind: "notJoinable", reason: "ended" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps a read-only copy to its own failure", async () => {
    respond(409, { _tag: "ConnectCircleReadOnlyError" });

    await expect(
      failureOf(createConnectedCallApi({ mirrorId: "mirror-1" }).join()),
    ).resolves.toEqual({ kind: "readOnly" });
  });

  it("keeps the workspace on chat messages from a connected workspace", async () => {
    respond(200, {
      messages: [
        {
          id: "m1",
          participantId: "p1",
          kind: "external",
          memberId: null,
          name: "Dana",
          workspaceName: "Rocicorp",
          image: null,
          imageTransformedAt: null,
          body: JSON.stringify(CHAT_DOC),
          createdAt: "2026-09-23T10:00:00.000Z",
          reactions: [],
          customEmoji: [],
        },
      ],
    });

    const [message] = await createConnectedCallApi({ mirrorId: "mirror-1" }).loadChatHistory();

    expect(message).toMatchObject({ kind: "external", name: "Dana", workspaceName: "Rocicorp" });
    expect(requestedUrl()).toBe("https://api.test/calls/connected/mirror-1/chat");
  });

  it("offers neither a live layer nor nudges", () => {
    const api = createConnectedCallApi({ mirrorId: "mirror-1" });

    expect("loadLive" in api).toBe(false);
    expect("nudge" in api).toBe(false);
  });
});
