import type { CallChatMessage } from "$lib/components/calls/types";
import type { CallRoomApi } from "./types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CallChatStore } from "./callChatStore.svelte";
import { CHAT_REACTION_TOPIC } from "./roomSignals";

const MESSAGE: CallChatMessage = {
  id: "m1",
  participantId: "participant-a",
  kind: "guest",
  memberId: null,
  name: "Priya",
  image: null,
  imageTransformedAt: null,
  body: {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "ship the annual toggle on Friday" }] },
    ],
  },
  createdAt: 1,
  reactions: [],
};

const AUTHOR = {
  participantId: "member:me",
  kind: "member" as const,
  memberId: "me",
  name: "Ada",
  image: null,
  imageTransformedAt: null,
};

const setup = () => {
  const api: CallRoomApi = {
    sendChat: vi.fn(async () => MESSAGE),
    reactChat: vi.fn(async () => []),
    loadChatHistory: vi.fn(async () => [MESSAGE]),
    connected: vi.fn(async () => undefined),
    loadLive: vi.fn(async () => null),
    nudge: vi.fn(async () => "sent" as const),
  };
  const store = new CallChatStore({
    api,
    author: () => AUTHOR,
    identity: () => "member:me",
    now: () => 2,
  });

  return { api, store };
};

const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

afterEach(() => {
  vi.clearAllMocks();
});

describe("CallChatStore reactions", () => {
  it("sends the emoji and adopts the server's summary", async () => {
    const { api, store } = setup();
    const summary = [{ emoji: "👀", count: 1, identities: ["member:me"] }];

    vi.mocked(api.reactChat).mockResolvedValueOnce(summary);
    await store.loadHistory();
    await store.react("m1", "👀");

    expect(api.reactChat).toHaveBeenCalledWith("m1", "👀");
    expect(store.messages[0]?.reactions).toEqual(summary);
  });

  it("rolls a failed reaction back", async () => {
    const { api, store } = setup();

    vi.mocked(api.reactChat).mockRejectedValueOnce(new Error("offline"));
    await store.loadHistory();

    const reacting = store.react("m1", "👍");

    expect(store.messages[0]?.reactions).toEqual([
      { emoji: "👍", count: 1, identities: ["member:me"] },
    ]);
    await reacting;

    expect(store.messages[0]?.reactions).toEqual([]);
  });

  it("applies a relayed reaction", async () => {
    const { store } = setup();

    await store.loadHistory();
    store.receive(
      encode({
        messageId: "m1",
        identity: "guest:g",
        emoji: "👀",
        action: "added",
        customEmoji: [],
      }),
      CHAT_REACTION_TOPIC,
    );

    expect(store.messages[0]?.reactions).toEqual([
      { emoji: "👀", count: 1, identities: ["guest:g"] },
    ]);
  });
});

describe("CallChatStore sending", () => {
  it("keeps the reason when the server refuses a stale quote", async () => {
    const { api, store } = setup();

    vi.mocked(api.sendChat).mockRejectedValueOnce(
      Object.assign(new Error("refused"), {
        _tag: "CallApiError",
        failure: { kind: "chatRefused", reason: "quote" },
      }),
    );
    await expect(store.send(MESSAGE.body)).resolves.toBe(false);

    expect(store.messages[0]).toMatchObject({
      id: "pending:1",
      failed: true,
      refusedReason: "quote",
    });
  });

  it("marks any other failure without a reason", async () => {
    const { api, store } = setup();

    vi.mocked(api.sendChat).mockRejectedValueOnce(new Error("offline"));
    await expect(store.send(MESSAGE.body)).resolves.toBe(false);

    expect(store.messages[0]?.failed).toBe(true);
    expect(store.messages[0]?.refusedReason).toBeUndefined();
  });

  it("says the message was confirmed once the server takes it", async () => {
    const { store } = setup();

    await expect(store.send(MESSAGE.body)).resolves.toBe(true);
    expect(store.messages.map(({ id }) => id)).toEqual(["m1"]);
  });
});

describe("CallChatStore names", () => {
  it("labels authors from other workspaces and keeps colleagues plain", async () => {
    const history: CallChatMessage[] = [
      { ...MESSAGE, id: "h1", kind: "member", memberId: "grace", name: "Grace Hopper" },
      { ...MESSAGE, id: "h2", kind: "external", name: "Dana Okafor", workspaceName: "Rocicorp" },
      { ...MESSAGE, id: "h3", kind: "external", name: "Kofi Mensah", workspaceName: "Acme" },
      { ...MESSAGE, id: "h4" },
    ];
    const api: CallRoomApi = {
      sendChat: vi.fn(async () => MESSAGE),
      reactChat: vi.fn(async () => []),
      loadChatHistory: vi.fn(async () => history),
      connected: vi.fn(async () => undefined),
      loadLive: vi.fn(async () => null),
      nudge: vi.fn(async () => "failed" as const),
    };
    const store = new CallChatStore({
      api,
      author: () => AUTHOR,
      identity: () => "external:actor-dana",
      now: () => 2,
      perspective: () => ({ memberWorkspace: "Northwind", homeWorkspace: "Rocicorp" }),
    });

    await store.loadHistory();

    expect(store.messages.map(({ name }) => name)).toEqual([
      "Grace Hopper · Northwind",
      "Dana Okafor",
      "Kofi Mensah · Acme",
      "Priya",
    ]);
  });

  it("labels people from a connected workspace at the host", async () => {
    const { api, store } = setup();

    vi.mocked(api.loadChatHistory).mockResolvedValueOnce([
      { ...MESSAGE, kind: "external", name: "Dana Okafor", workspaceName: "Rocicorp" },
    ]);
    await store.loadHistory();

    expect(store.messages[0]?.name).toBe("Dana Okafor · Rocicorp");
  });
});
