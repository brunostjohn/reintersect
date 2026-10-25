import { afterEach, describe, expect, it, vi } from "vitest";
import { createGuestCallApi, createMemberCallApi } from "./callApi";
import { CallApiError } from "./callApiCodec";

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

const GUEST = { name: "Priya", email: "priya@northwind.test" };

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

vi.stubGlobal("fetch", fetchMock);

afterEach(() => {
  fetchMock.mockReset();
});

describe("createMemberCallApi", () => {
  it("maps a refused join to its closed reason", async () => {
    respond(409, { _tag: "CallNotJoinableError", callId: "call-1", reason: "tooEarly" });

    await expect(failureOf(createMemberCallApi({ callId: "call-1" }).join())).resolves.toEqual({
      kind: "notJoinable",
      reason: "tooEarly",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps another live call to that call's id", async () => {
    respond(409, { _tag: "AnotherCallLiveError", postId: "post-1", callId: "call-2" });

    await expect(failureOf(createMemberCallApi({ callId: "call-1" }).join())).resolves.toEqual({
      kind: "anotherCallLive",
      callId: "call-2",
      postId: "post-1",
    });
  });

  it("joins a just-started call once the server has committed it", async () => {
    respond(404, { _tag: "CallNotFoundError", callId: "call-1" });
    respond(200, {
      url: "wss://livekit.test",
      token: "token-1",
      identity: "member:member-1",
      roomName: "room-1",
      participantId: "participant-1",
      roomDevice: false,
    });

    await expect(createMemberCallApi({ callId: "call-1" }).join()).resolves.toMatchObject({
      token: "token-1",
      participantId: "participant-1",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stops waiting for a call the server never finds after a few seconds", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ _tag: "CallNotFoundError", callId: "call-1" }), {
          status: 404,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    try {
      const failure = failureOf(createMemberCallApi({ callId: "call-1" }).join());
      await vi.advanceTimersByTimeAsync(10_000);

      await expect(failure).resolves.toEqual({ kind: "unavailable" });
      expect(fetchMock.mock.calls.length).toBeGreaterThan(1);
      expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(6);
    } finally {
      vi.useRealTimers();
    }
  });

  it("maps transport failures to unavailable", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));

    await expect(failureOf(createMemberCallApi({ callId: "call-1" }).end())).resolves.toEqual({
      kind: "unavailable",
    });
  });

  it("decodes chat bodies and converts timestamps to epoch milliseconds", async () => {
    respond(200, {
      messages: [
        {
          id: "m1",
          participantId: "p1",
          kind: "guest",
          memberId: null,
          name: "Priya",
          image: null,
          imageTransformedAt: null,
          body: JSON.stringify(CHAT_DOC),
          createdAt: "2026-09-23T10:00:00.000Z",
          reactions: [{ emoji: "🎉", count: 1, identities: ["member:m2"] }],
          customEmoji: [],
        },
      ],
    });

    const [message] = await createMemberCallApi({ callId: "call-1" }).loadChatHistory();

    expect(message?.createdAt).toBe(Date.parse("2026-09-23T10:00:00.000Z"));
    expect(message?.body).toEqual(CHAT_DOC);
    expect(message?.reactions).toEqual([{ emoji: "🎉", count: 1, identities: ["member:m2"] }]);
  });

  it("sends the chat document serialized", async () => {
    respond(200, {
      id: "m1",
      participantId: "p1",
      kind: "member",
      memberId: "member-1",
      name: "Ada",
      image: "avatars/ada.png",
      imageTransformedAt: null,
      body: JSON.stringify(CHAT_DOC),
      createdAt: "2026-09-23T10:00:00.000Z",
      reactions: [],
      customEmoji: [],
    });

    const message = await createMemberCallApi({ callId: "call-1" }).sendChat(CHAT_DOC);
    const [request, init] = fetchMock.mock.calls[0] ?? [];
    const sent = await new Request(request as RequestInfo, init).json();

    expect(sent).toEqual({ body: JSON.stringify(CHAT_DOC) });
    expect(message).toMatchObject({ memberId: "member-1", body: CHAT_DOC });
    expect(message.image).toMatch(/avatars\/ada\.png$/);
  });

  it("reads the call's context from its own path", async () => {
    const context = {
      settled: { decisions: [], owners: [] },
      open: [
        {
          memoryId: "memory-1",
          memberId: "member-1",
          name: "Ada",
          text: "Ada: send the partner brief",
          dueAt: Date.UTC(2026, 8, 25),
          permalink: null,
          sourceLabel: null,
          quote: null,
        },
      ],
      lastCall: null,
      topics: ["R&D grant sign-off"],
      related: [
        {
          id: "decision-1",
          kind: "decision",
          title: "File the R&D claim in October",
          quote: "We file the R&D claim in October, not before.",
          circleName: "Co-Founders",
          circleEmoji: "🧭",
          permalink: "/circles/co-founders/conversation/post-9#decision",
          at: Date.UTC(2026, 8, 12),
        },
      ],
    };
    respond(200, context);

    const loaded = await createMemberCallApi({ callId: "call-1" }).context();
    const [request, init] = fetchMock.mock.calls[0] ?? [];

    expect(new URL(new Request(request as RequestInfo, init).url).pathname).toBe(
      "/calls/call-1/context",
    );
    expect(loaded).toEqual(context);
    expect(loaded.topics).toEqual(["R&D grant sign-off"]);
    expect(loaded.related.map(({ kind, circleName }) => [kind, circleName])).toEqual([
      ["decision", "Co-Founders"],
    ]);
  });

  it("maps a context failure to unavailable", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));

    await expect(failureOf(createMemberCallApi({ callId: "call-1" }).context())).resolves.toEqual({
      kind: "unavailable",
    });
  });

  it("reads the live state and converts echo times to epoch milliseconds", async () => {
    const echo = {
      id: "echo-1",
      kind: "decision",
      text: "Annual pricing ships before the beta",
      quote: "We agreed annual goes first.",
      permalink: "/circles/launch/conversations/post-1",
      observedAt: "2026-09-20T10:00:00.000Z",
      sourceLabel: "Pricing sync",
      memberId: null,
      action: null,
      atMs: null,
    };
    const moment = {
      id: "moment-1",
      kind: "promise",
      atMs: 612_000,
      seq: 9,
      participantIdentity: "member:m1",
      name: "Grace Hopper",
      text: "I'll draft the savings line tonight.",
      mentionedMemberId: null,
    };
    const headline = { text: "on the pricing page now", atMs: 660_000 };
    respond(200, {
      listener: "listening",
      offRecordSince: null,
      echoes: [echo],
      headline,
      moments: [moment],
      agenda: null,
      doIts: [],
      items: [],
      topics: null,
    });

    const live = await createMemberCallApi({ callId: "call-1" }).live();
    const [request, init] = fetchMock.mock.calls[0] ?? [];

    expect(new URL(new Request(request as RequestInfo, init).url).pathname).toBe(
      "/calls/call-1/live",
    );
    expect(live).toEqual({
      listener: "listening",
      offRecordSince: null,
      echoes: [{ ...echo, observedAt: Date.parse("2026-09-20T10:00:00.000Z") }],
      headline,
      moments: [moment],
      agenda: null,
      doIts: [],
      items: [],
      topics: null,
      voices: null,
      speakers: [],
    });
  });

  it("reads the call's items with their times in milliseconds and the topics", async () => {
    const item = {
      id: "call-1_note_42",
      kind: "note",
      status: "open",
      text: "Austin should check out the calls feature",
      quote: "we should leave a note for Austin",
      seq: 42,
      atMs: 612_000,
      speakerIdentity: "member:m1",
      speakerName: "Bruno St John",
      ownerParticipantId: null,
      ownerIdentity: null,
      ownerName: null,
      ownerMemberId: null,
      addresseeMemberId: "member-austin",
      addresseeName: "Austin Reed",
      reachesAt: "2026-10-01T07:00:00.000Z",
      createdAt: "2026-09-30T14:10:00.000Z",
    };
    respond(200, {
      listener: "listening",
      offRecordSince: null,
      echoes: [],
      headline: null,
      moments: [],
      agenda: null,
      doIts: [],
      items: [item],
      topics: { revision: 2, topics: ["calls feature"], atMs: 660_000 },
    });

    const live = await createMemberCallApi({ callId: "call-1" }).live();

    expect(live.items).toEqual([
      {
        ...item,
        reachesAt: Date.parse("2026-10-01T07:00:00.000Z"),
        createdAt: Date.parse("2026-09-30T14:10:00.000Z"),
      },
    ]);
    expect(live.topics).toEqual({ revision: 2, topics: ["calls feature"] });
  });

  it("reads the still open list and the do it runs with times in milliseconds", async () => {
    const item = {
      id: "question_call-0_0",
      kind: "question",
      text: "Do we show the per-seat price or the total?",
      sourceLabel: "Last call · Sep 3",
      permalink: null,
      memberId: null,
      coveredAt: "2026-09-20T10:05:00.000Z",
      coveredQuote: "Per seat.",
      coveredSeq: 12,
    };
    const doIt = {
      echoId: "echo-request",
      memberId: "m1",
      name: "Bruno",
      conversationId: "conversation-1",
      task: "Get the Q2 numbers",
      state: "running",
      summary: null,
      startedAt: "2026-09-20T10:00:00.000Z",
      finishedAt: null,
    };
    respond(200, {
      listener: "listening",
      offRecordSince: null,
      echoes: [],
      headline: null,
      moments: [],
      agenda: { builtAt: "2026-09-20T09:58:00.000Z", items: [item] },
      doIts: [doIt],
      items: [],
      topics: null,
    });

    const live = await createMemberCallApi({ callId: "call-1" }).live();

    expect(live.agenda).toEqual({
      builtAt: Date.parse("2026-09-20T09:58:00.000Z"),
      items: [{ ...item, coveredAt: Date.parse("2026-09-20T10:05:00.000Z") }],
    });
    expect(live.doIts).toEqual([{ ...doIt, startedAt: Date.parse("2026-09-20T10:00:00.000Z") }]);
  });

  it("asks a missing member to join and reads the answer", async () => {
    respond(200, { status: "sent" });

    await expect(createMemberCallApi({ callId: "call-1" }).nudge("m7")).resolves.toBe("sent");

    const [request, init] = fetchMock.mock.calls[0] ?? [];
    const sent = new Request(request as RequestInfo, init);

    expect(new URL(sent.url).pathname).toBe("/calls/call-1/nudge");
    expect(await sent.json()).toEqual({ memberId: "m7" });
  });

  it("reads a spent nudge budget as already asked", async () => {
    respond(409, { _tag: "CallNudgeAlreadySentError", callId: "call-1", memberId: "m7" });

    await expect(createMemberCallApi({ callId: "call-1" }).nudge("m7")).resolves.toBe("already");
  });

  it("reads any other nudge failure as failed", async () => {
    respond(400, { _tag: "CallNudgeTargetInvalidError", callId: "call-1", memberId: "m7" });
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));

    const api = createMemberCallApi({ callId: "call-1" });

    await expect(api.nudge("m7")).resolves.toBe("failed");
    await expect(api.nudge("m7")).resolves.toBe("failed");
  });

  it("asks the server to take the call off the record", async () => {
    respond(200, { offRecordSince: 1_700_000_000_000 });

    await createMemberCallApi({ callId: "call-1" }).setOffRecord(true);

    const [request, init] = fetchMock.mock.calls[0] ?? [];
    const sent = new Request(request as RequestInfo, init);

    expect(new URL(sent.url).pathname).toBe("/calls/call-1/off-record");
    expect(await sent.json()).toEqual({ offRecord: true });
  });

  it("marks the room recording as pending on its own path", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await createMemberCallApi({ callId: "call-1" }).preconnect.start();

    const [request, init] = fetchMock.mock.calls[0] ?? [];
    const sent = new Request(request as RequestInfo, init);

    expect(sent.method).toBe("POST");
    expect(new URL(sent.url).pathname).toBe("/calls/call-1/preconnect/start");
  });

  it("uploads the room recording as raw PCM with its capture details", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    const pcm = Int16Array.from([1, -2, 3, -4]);

    await createMemberCallApi({ callId: "call-1" }).preconnect.upload({
      pcm,
      durationMs: 6200,
      rttMs: 120,
    });

    const [request, init] = fetchMock.mock.calls[0] ?? [];
    const sent = new Request(request as RequestInfo, init);
    const url = new URL(sent.url);

    expect(sent.method).toBe("PUT");
    expect(url.pathname).toBe("/calls/call-1/preconnect");
    expect(Object.fromEntries(url.searchParams)).toEqual({ durationMs: "6200", rttMs: "120" });
    expect(sent.headers.get("content-type")).toBe("application/octet-stream");
    expect(Array.from(new Int16Array(await sent.arrayBuffer()))).toEqual([1, -2, 3, -4]);
  });

  it("rejects a refused upload so the device drops the recording", async () => {
    respond(403, { _tag: "CallPreconnectRefusedError", callId: "call-1", reason: "notRoomDevice" });

    await expect(
      failureOf(
        createMemberCallApi({ callId: "call-1" }).preconnect.upload({
          pcm: Int16Array.from([1]),
          durationMs: 10,
          rttMs: 0,
        }),
      ),
    ).resolves.toEqual({ kind: "unavailable" });
  });

  it("dismisses an item on its own path", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await createMemberCallApi({ callId: "call-1" }).dismissItem("call-1_note_42");

    const [request, init] = fetchMock.mock.calls[0] ?? [];
    const sent = new Request(request as RequestInfo, init);

    expect(sent.method).toBe("POST");
    expect(new URL(sent.url).pathname).toBe("/calls/call-1/items/call-1_note_42/dismiss");
  });

  it("reassigns an item to a participant identity", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await createMemberCallApi({ callId: "call-1" }).reassignItem("call-1_action_7", "member:m2");

    const [request, init] = fetchMock.mock.calls[0] ?? [];
    const sent = new Request(request as RequestInfo, init);

    expect(new URL(sent.url).pathname).toBe("/calls/call-1/items/call-1_action_7/reassign");
    expect(await sent.json()).toEqual({ identity: "member:m2" });
  });

  it("rejects a refused item change so the room can put it back", async () => {
    respond(409, {
      _tag: "CallLiveItemRefusedError",
      callId: "call-1",
      itemId: "call-1_action_7",
      reason: "dismissed",
    });

    await expect(
      failureOf(createMemberCallApi({ callId: "call-1" }).reassignItem("call-1_action_7", "x")),
    ).resolves.toEqual({ kind: "unavailable" });
  });

  it("loads no live state when the request fails", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));

    await expect(createMemberCallApi({ callId: "call-1" }).loadLive()).resolves.toBeNull();
  });
});

describe("chat messages", () => {
  it("maps a refused quote to its reason", async () => {
    respond(400, { _tag: "CallChatMessageInvalidError", reason: "quote" });

    await expect(
      failureOf(createMemberCallApi({ callId: "call-1" }).sendChat(CHAT_DOC)),
    ).resolves.toEqual({ kind: "chatRefused", reason: "quote" });
  });
});

describe("chat reactions", () => {
  it("posts the emoji to the message and returns the fresh summary", async () => {
    respond(200, [{ emoji: "👍", count: 1, identities: ["member:me"] }]);

    const reactions = await createMemberCallApi({ callId: "call-1" }).reactChat("m1", "👍");
    const [request, init] = fetchMock.mock.calls[0] ?? [];
    const sent = new Request(request as RequestInfo, init);

    expect(new URL(sent.url).pathname).toBe("/calls/call-1/chat/m1/reactions");
    expect(await sent.json()).toEqual({ emoji: "👍" });
    expect(reactions).toEqual([{ emoji: "👍", count: 1, identities: ["member:me"] }]);
  });

  it("refuses text that isn't an emoji before calling the server", async () => {
    await expect(
      failureOf(createMemberCallApi({ callId: "call-1" }).reactChat("m1", "nice")),
    ).resolves.toEqual({ kind: "unavailable" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("createGuestCallApi", () => {
  it("sends the credential as a bearer token", async () => {
    respond(200, { status: "lobby", scheduledFor: null, presentCount: 0, present: [] });

    await createGuestCallApi({ shareToken: "share" }).state("p1.secret");

    const [request, init] = fetchMock.mock.calls[0] ?? [];
    const headers = new Headers(init?.headers ?? (request as Request | undefined)?.headers);

    expect(headers.get("authorization")).toBe("Bearer p1.secret");
  });

  it("treats a lobby refusal as a lobby result", async () => {
    respond(409, { _tag: "CallNotJoinableError", callId: "call-1", reason: "lobby" });

    await expect(createGuestCallApi({ shareToken: "share" }).join("p1.secret")).resolves.toEqual({
      lobby: true,
    });
  });

  it("reports an ended call when the credential closed with it", async () => {
    respond(401, { _tag: "CallGuestUnauthorizedError", reason: "ended" });

    await expect(createGuestCallApi({ shareToken: "share" }).state("p1.secret")).resolves.toEqual({
      status: "ended",
      scheduledFor: null,
      presentCount: 0,
      present: [],
    });
  });

  it("offers a guest room neither live state nor nudges", () => {
    const room = createGuestCallApi({ shareToken: "share" }).roomApi("p1.secret");

    expect(room.loadLive).toBeUndefined();
    expect(room.nudge).toBeUndefined();
  });

  it("maps an invalid link to its reason", async () => {
    respond(404, { _tag: "CallLinkInvalidError", reason: "rotated" });

    await expect(
      failureOf(createGuestCallApi({ shareToken: "share" }).linkInfo()),
    ).resolves.toEqual({ kind: "linkInvalid", reason: "rotated" });
  });

  it("reads a refused entry as a dead link", async () => {
    respond(404, { _tag: "CallLinkInvalidError", reason: "ended" });

    await expect(
      failureOf(createGuestCallApi({ shareToken: "share" }).enter(GUEST)),
    ).resolves.toEqual({ kind: "linkInvalid", reason: "ended" });
  });

  it("reads a join refused because the call closed as a dead link, never unavailable", async () => {
    respond(401, { _tag: "CallGuestUnauthorizedError", reason: "ended" });

    await expect(
      failureOf(createGuestCallApi({ shareToken: "share" }).join("p1.secret")),
    ).resolves.toEqual({ kind: "linkInvalid", reason: "ended" });
  });

  it("keeps any other refused credential unauthorized", async () => {
    respond(401, { _tag: "CallGuestUnauthorizedError", reason: "expired" });

    await expect(
      failureOf(createGuestCallApi({ shareToken: "share" }).join("p1.secret")),
    ).resolves.toEqual({ kind: "unauthorized", reason: "expired" });
  });

  it("reads guest chat refused because the call closed as a dead link", async () => {
    respond(401, { _tag: "CallGuestUnauthorizedError", reason: "ended" });

    await expect(
      failureOf(
        createGuestCallApi({ shareToken: "share" }).roomApi("p1.secret").sendChat(CHAT_DOC),
      ),
    ).resolves.toEqual({ kind: "linkInvalid", reason: "ended" });
  });
});
