import type { JSONContent } from "@tiptap/core";
import type { Room } from "livekit-client";
import type { CallLiveState } from "$lib/components/calls/types";
import type { CallRoomApi, CallRoomEvent } from "./types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CallRoom } from "./callRoom.svelte";

type Listener = (...args: never[]) => void;

interface FakePublication {
  source: string;
  track?: { stop: () => void; sid: string };
  audioTrack?: { setProcessor: (processor: unknown) => Promise<void> };
  isMuted: boolean;
  trackSid: string;
}

class FakeParticipant {
  readonly trackPublications = new Map<string, FakePublication>();
  readonly attributes: Record<string, string> = {};
  connectionQuality = "excellent";
  isScreenShareEnabled = false;
  kind = 0;

  constructor(
    readonly identity: string,
    readonly name: string,
    readonly isLocal = false,
    readonly sid = `PA_${identity}`,
  ) {}

  publish(source: string, isMuted = false) {
    const publication = {
      source,
      isMuted,
      trackSid: `TR_${source}`,
      track: { stop: vi.fn(), sid: `TR_${source}` },
      audioTrack: { setProcessor: vi.fn(() => Promise.resolve()) },
    };

    this.trackPublications.set(source, publication);

    return publication;
  }

  setMicrophoneEnabled = vi.fn((enabled: boolean) => {
    this.publish("microphone", !enabled);

    return Promise.resolve();
  });

  setCameraEnabled = vi.fn((enabled: boolean) => {
    this.publish("camera", !enabled);

    return Promise.resolve();
  });

  setScreenShareEnabled = vi.fn((enabled: boolean) => {
    this.isScreenShareEnabled = enabled;

    return Promise.resolve();
  });

  setAttributes = vi.fn((attributes: Record<string, string>) => {
    Object.assign(this.attributes, attributes);

    return Promise.resolve();
  });
}

class FakeRoom {
  readonly listeners = new Map<string, Set<Listener>>();
  readonly localParticipant = new FakeParticipant("member:self", "Ada", true);
  readonly remoteParticipants = new Map<string, FakeParticipant>();
  activeSpeakers: FakeParticipant[] = [];
  canPlaybackAudio = true;
  connect = vi.fn(async (_url: string, _token: string) => undefined);
  disconnect = vi.fn(async () => undefined);
  prepareConnection = vi.fn(async () => undefined);
  startAudio = vi.fn(() => {
    this.canPlaybackAudio = true;

    return Promise.resolve();
  });
  switchActiveDevice = vi.fn(async () => true);
  getActiveDevice = vi.fn(() => undefined);

  on(event: string, listener: Listener) {
    const set = this.listeners.get(event) ?? new Set();

    set.add(listener);
    this.listeners.set(event, set);

    return this;
  }

  off(event: string, listener: Listener) {
    this.listeners.get(event)?.delete(listener);

    return this;
  }

  emit(event: string, ...args: unknown[]) {
    for (const listener of this.listeners.get(event) ?? []) {
      (listener as (...values: unknown[]) => void)(...args);
    }
  }

  listenerCount() {
    return [...this.listeners.values()].reduce((total, set) => total + set.size, 0);
  }
}

const chatDoc = (text: string): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const createApi = () =>
  ({
    sendChat: vi.fn(async (body: JSONContent) => ({
      id: "server-1",
      participantId: "participant-self",
      kind: "member" as const,
      memberId: "self",
      name: "Ada",
      image: null,
      imageTransformedAt: null,
      body,
      createdAt: 10,
      reactions: [],
    })),
    reactChat: vi.fn(async () => []),
    loadChatHistory: vi.fn(async () => []),
    connected: vi.fn(async () => undefined),
    loadLive: vi.fn(async (): Promise<CallLiveState | null> => null),
    nudge: vi.fn(async () => "sent" as const),
  }) satisfies CallRoomApi;

const MEDIA = {
  url: "wss://call",
  token: "token-1",
  mic: true,
  cam: false,
  deviceIds: { audioinput: null, videoinput: null, audiooutput: null },
};

const setup = (clock = { now: 1000 }) => {
  const rooms: FakeRoom[] = [];
  const events: CallRoomEvent[] = [];
  const api = createApi();
  const call = new CallRoom({
    factory: () => {
      const room = new FakeRoom();
      rooms.push(room);

      return Promise.resolve(room as unknown as Room);
    },
    profiles: () =>
      new Map([["self", { name: "Ada Lovelace", image: null, imageTransformedAt: null }]]),
    api,
    selfKind: "member",
    onEvent: (event) => events.push(event),
    noiseFilter: () => Promise.resolve(null),
    now: () => clock.now,
    timelineOriginMs: () => 0,
  });

  return { call, rooms, events, api };
};

const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

const echoWire = (id: string, observedAt = "2026-09-20T10:00:00.000Z") => ({
  id,
  kind: "decision",
  text: `Decision ${id}`,
  quote: null,
  permalink: null,
  observedAt,
  sourceLabel: null,
  memberId: null,
  action: null,
  atMs: null,
});

const momentWire = (id: string, atMs: number, overrides: Record<string, unknown> = {}) => ({
  id,
  kind: "agreement" as const,
  atMs,
  seq: 1,
  participantIdentity: "member:m2",
  name: "Grace",
  text: `Moment ${id}`,
  mentionedMemberId: null,
  ...overrides,
});

const liveState = (overrides: Partial<CallLiveState>): CallLiveState => ({
  listener: "listening",
  offRecordSince: null,
  echoes: [],
  headline: null,
  moments: [],
  agenda: null,
  doIts: [],
  items: [],
  topics: null,
  voices: null,
  speakers: [],
  ...overrides,
});

const itemWire = (id: string, atMs: number, overrides: Record<string, unknown> = {}) => ({
  id,
  kind: "agreement" as const,
  status: "open" as const,
  text: `Item ${id}`,
  quote: `Quote ${id}`,
  seq: 1,
  atMs,
  speakerIdentity: "member:m2",
  speakerName: "Grace",
  ownerParticipantId: null,
  ownerIdentity: null,
  ownerName: null,
  ownerMemberId: null,
  addresseeMemberId: null,
  addresseeName: null,
  reachesAt: null,
  createdAt: "2026-09-20T10:00:00.000Z",
  ...overrides,
});

const echoView = (id: string, observedAt = "2026-09-20T10:00:00.000Z") => ({
  ...echoWire(id, observedAt),
  kind: "decision" as const,
  observedAt: Date.parse(observedAt),
});

const segmentWire = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  seq: 1,
  participantIdentity: "guest:g1",
  name: "Priya",
  startMs: 1000,
  endMs: 2000,
  text: "Can we look at annual?",
  final: true,
  ...overrides,
});

const deferred = <T>() => {
  const holder: { resolve?: (value: T) => void } = {};
  const promise = new Promise<T>((resolve) => {
    holder.resolve = resolve;
  });

  return { promise, resolve: (value: T) => holder.resolve?.(value) };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CallRoom", () => {
  it("connects, reports the participant sid and publishes chosen media", async () => {
    const { call, rooms, events, api } = setup();

    await call.connect(MEDIA);
    const [room] = rooms;

    expect(room?.connect).toHaveBeenCalledWith("wss://call", "token-1");
    expect(api.connected).toHaveBeenCalledWith("PA_member:self");
    expect(room?.localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(true, undefined);
    expect(call.phase).toBe("connected");
    expect(call.joinedAtMs).toBe(1000);
    expect(call.local.micEnabled).toBe(true);
    expect(call.participants[0]?.name).toBe("Ada Lovelace");
    expect(events[0]).toEqual({ type: "joined", participantCount: 1 });
  });

  it("marks the room recording once the server confirms the connection, then publishes the room microphone", async () => {
    const { call, api } = setup();
    const confirmed = deferred<undefined>();
    const preconnect = {
      start: vi.fn(async () => undefined),
      upload: vi.fn(async () => undefined),
    };
    const microphone = {
      publish: vi.fn(async () => true),
      mark: vi.fn(async () => undefined),
      release: vi.fn(),
    };

    Object.assign(api, { preconnect });
    api.connected.mockImplementationOnce(() => confirmed.promise);

    const connecting = call.connect({ ...MEDIA, microphone });

    await vi.waitFor(() => expect(api.connected).toHaveBeenCalled());

    expect(microphone.mark).not.toHaveBeenCalled();
    expect(microphone.publish).not.toHaveBeenCalled();

    confirmed.resolve(undefined);
    await connecting;

    expect(microphone.mark).toHaveBeenCalledWith(preconnect);
    expect(microphone.publish).toHaveBeenCalledTimes(1);
    expect(microphone.mark.mock.invocationCallOrder[0]).toBeLessThan(
      microphone.publish.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("publishes the room microphone without first words when the server can't confirm the connection", async () => {
    const { call, api } = setup();
    const preconnect = {
      start: vi.fn(async () => undefined),
      upload: vi.fn(async () => undefined),
    };
    const microphone = {
      publish: vi.fn(async () => true),
      mark: vi.fn(async () => undefined),
      release: vi.fn(),
    };

    Object.assign(api, { preconnect });
    api.connected.mockImplementationOnce(() => Promise.reject(new Error("offline")));

    await call.connect({ ...MEDIA, microphone });

    expect(microphone.mark).toHaveBeenCalledWith(undefined);
    expect(microphone.publish).toHaveBeenCalledTimes(1);
  });

  it("rebuilds participants and speaking state from room events", async () => {
    const { call, rooms } = setup();

    await call.connect(MEDIA);
    const [room] = rooms;
    const guest = new FakeParticipant("guest:g1", "Priya");

    room?.remoteParticipants.set(guest.identity, guest);
    room?.emit("participantConnected", guest);
    expect(call.participants.map(({ name }) => name)).toEqual(["Ada Lovelace", "Priya"]);

    if (room) room.activeSpeakers = [guest];
    room?.emit("activeSpeakersChanged", [guest]);
    expect(call.participants[1]?.isSpeaking).toBe(true);

    call.pin("guest:g1");
    expect(call.pinnedIdentity).toBe("guest:g1");

    room?.remoteParticipants.delete(guest.identity);
    room?.emit("participantDisconnected", guest);
    expect(call.participants).toHaveLength(1);
    expect(call.pinnedIdentity).toBeNull();
  });

  it("routes chat and system data messages by topic", async () => {
    const { call, rooms } = setup();

    await call.connect(MEDIA);
    const [room] = rooms;
    const chat = {
      id: "c1",
      participantId: "g1",
      kind: "guest",
      memberId: null,
      name: "Priya",
      image: null,
      imageTransformedAt: null,
      createdAt: "2026-09-23T10:00:00.000Z",
      reactions: [],
      customEmoji: [],
    };

    room?.emit(
      "dataReceived",
      encode({ ...chat, body: JSON.stringify(chatDoc("Hi")) }),
      undefined,
      undefined,
      "call.chat",
    );
    room?.emit("dataReceived", encode({ nope: true }), undefined, undefined, "call.chat");
    room?.emit(
      "dataReceived",
      encode({ kind: "capWarning", minutes: 10 }),
      undefined,
      undefined,
      "call.system",
    );

    expect(call.chat).toEqual([
      { ...chat, body: chatDoc("Hi"), createdAt: Date.parse("2026-09-23T10:00:00.000Z") },
    ]);
    expect(call.systemNotice).toEqual({ kind: "capWarning", minutes: 10 });

    room?.emit(
      "dataReceived",
      encode({
        messageId: "c1",
        identity: "member:m2",
        emoji: "🎉",
        action: "added",
        customEmoji: [],
      }),
      undefined,
      undefined,
      "call.chat.reaction",
    );

    expect(call.chat[0]?.reactions).toEqual([{ emoji: "🎉", count: 1, identities: ["member:m2"] }]);
  });

  it("routes transcript, echo and listener data messages by topic", async () => {
    const { call, rooms } = setup();

    await call.connect(MEDIA);
    const [room] = rooms;
    const emit = (value: unknown, topic: string) =>
      room?.emit("dataReceived", encode(value), undefined, undefined, topic);

    emit(segmentWire("s1", { seq: -1, final: false, text: "Can we" }), "call.transcript.segment");
    emit(segmentWire("s1"), "call.transcript.segment");
    emit({ nope: true }, "call.transcript.segment");
    emit(echoWire("e1"), "call.echo");
    emit(echoWire("e2"), "call.echo");
    emit(echoWire("e1"), "call.echo");
    emit({ state: "listening" }, "call.listener");
    emit({ state: "asleep" }, "call.listener");

    expect(call.transcript).toEqual([segmentWire("s1")]);
    expect(call.echoes).toEqual([echoView("e2"), echoView("e1")]);
    expect(call.listener).toBe("listening");
  });

  it("seeds echoes newest first and the listener from the live state on connect", async () => {
    const { call, api } = setup();

    vi.mocked(api.loadLive).mockResolvedValueOnce(
      liveState({
        listener: "paused",
        echoes: [
          echoView("e1", "2026-09-20T10:00:00.000Z"),
          echoView("e2", "2026-09-20T10:01:00.000Z"),
        ],
      }),
    );
    await call.connect(MEDIA);

    expect(api.loadLive).toHaveBeenCalledTimes(1);
    expect(call.listener).toBe("paused");
    expect(call.echoes.map(({ id }) => id)).toEqual(["e2", "e1"]);
    expect(call.seededEchoIds).toEqual(new Set(["e1", "e2"]));
  });

  it("orders a late join's echoes newest first and seeds only the loaded ones", async () => {
    const { call, api, rooms } = setup();
    const live = deferred<CallLiveState | null>();

    vi.mocked(api.loadLive).mockReturnValueOnce(live.promise);
    const connecting = call.connect(MEDIA);

    await vi.waitFor(() => expect(api.loadLive).toHaveBeenCalled());
    rooms[0]?.emit(
      "dataReceived",
      encode(echoWire("c", "2026-09-20T10:02:00.000Z")),
      undefined,
      undefined,
      "call.echo",
    );
    live.resolve(
      liveState({
        echoes: [
          echoView("a", "2026-09-20T10:00:00.000Z"),
          echoView("b", "2026-09-20T10:01:00.000Z"),
        ],
      }),
    );
    await connecting;

    expect(call.echoes.map(({ id }) => id)).toEqual(["c", "b", "a"]);
    expect(call.seededEchoIds).toEqual(new Set(["a", "b"]));
  });

  it("keeps echoes that arrive while the live state loads ahead of it", async () => {
    const { call, api, rooms } = setup();
    const live = deferred<CallLiveState | null>();

    vi.mocked(api.loadLive).mockReturnValueOnce(live.promise);
    const connecting = call.connect(MEDIA);

    await vi.waitFor(() => expect(api.loadLive).toHaveBeenCalled());
    const emit = (value: unknown, topic: string) =>
      rooms[0]?.emit("dataReceived", encode(value), undefined, undefined, topic);

    emit(echoWire("e3", "2026-09-20T10:02:00.000Z"), "call.echo");
    emit(echoWire("e2", "2026-09-20T10:01:00.000Z"), "call.echo");
    emit({ state: "listening" }, "call.listener");
    live.resolve(
      liveState({
        listener: "down",
        echoes: [echoView("e1"), echoView("e2", "2026-09-20T10:01:00.000Z")],
      }),
    );
    await connecting;

    expect(call.echoes.map(({ id }) => id)).toEqual(["e3", "e2", "e1"]);
    expect(call.seededEchoIds).toEqual(new Set(["e1"]));
    expect(call.listener).toBe("listening");
  });

  it("follows the record topic ahead of the live state and forgets it on leave", async () => {
    const { call, api, rooms } = setup();
    const live = deferred<CallLiveState | null>();

    vi.mocked(api.loadLive).mockReturnValueOnce(live.promise);
    const connecting = call.connect(MEDIA);

    await vi.waitFor(() => expect(api.loadLive).toHaveBeenCalled());
    const emit = (value: unknown) =>
      rooms[0]?.emit("dataReceived", encode(value), undefined, undefined, "call.record");

    emit({ offRecord: true, since: 5000, byName: "Grace" });
    emit({ offRecord: "maybe" });
    expect(call.offRecord).toEqual({ since: 5000, byName: "Grace" });

    emit({ offRecord: false, since: null, byName: "Grace" });
    live.resolve(liveState({ offRecordSince: 4000 }));
    await connecting;

    expect(call.offRecord).toBeNull();

    emit({ offRecord: true, since: 6000, byName: null });
    expect(call.offRecord).toEqual({ since: 6000, byName: null });

    await call.disconnect("left");

    expect(call.offRecord).toBeNull();
  });

  it("seeds the off the record state from the live state without a name", async () => {
    const { call, api } = setup();

    vi.mocked(api.loadLive).mockResolvedValueOnce(liveState({ offRecordSince: 4000 }));
    await call.connect(MEDIA);

    expect(call.offRecord).toEqual({ since: 4000, byName: null });
  });

  it("routes moments and headlines and merges them with the live state", async () => {
    const { call, api, rooms } = setup();
    const live = deferred<CallLiveState | null>();

    vi.mocked(api.loadLive).mockReturnValueOnce(live.promise);
    const connecting = call.connect(MEDIA);

    await vi.waitFor(() => expect(api.loadLive).toHaveBeenCalled());
    const emit = (value: unknown, topic: string) =>
      rooms[0]?.emit("dataReceived", encode(value), undefined, undefined, topic);

    emit(momentWire("m3", 3000), "call.moment");
    emit({ nope: true }, "call.moment");
    emit({ text: "on the pricing page now", atMs: 4000 }, "call.headline");
    live.resolve(
      liveState({
        headline: { text: "on the invite email", atMs: 2000 },
        moments: [momentWire("m1", 1000), momentWire("m3", 3000)],
      }),
    );
    await connecting;

    expect(call.moments.map(({ id }) => id)).toEqual(["m1", "m3"]);
    expect(call.headline).toEqual({ text: "on the pricing page now", atMs: 4000 });
  });

  it("routes items and topics, merges them with the live state and forgets them on leave", async () => {
    const { call, api, rooms } = setup();
    const live = deferred<CallLiveState | null>();

    vi.mocked(api.loadLive).mockReturnValueOnce(live.promise);
    const connecting = call.connect(MEDIA);

    await vi.waitFor(() => expect(api.loadLive).toHaveBeenCalled());
    const emit = (value: unknown, topic: string) =>
      rooms[0]?.emit("dataReceived", encode(value), undefined, undefined, topic);

    emit(itemWire("call_agreement_3", 3000, { status: "dismissed" }), "call.item");
    emit({ revision: 2, topics: ["annual pricing"], atMs: 3000 }, "call.topics");
    live.resolve(
      liveState({
        items: [
          { ...itemWire("call_agreement_1", 1000), createdAt: 10 },
          { ...itemWire("call_agreement_3", 3000), createdAt: 10 },
        ],
        topics: { revision: 1, topics: ["invite email"] },
      }),
    );
    await connecting;

    expect(call.items.map(({ id, status }) => [id, status])).toEqual([
      ["call_agreement_1", "open"],
      ["call_agreement_3", "dismissed"],
    ]);
    expect(call.topics).toEqual({ revision: 2, topics: ["annual pricing"] });

    rooms[0]?.emit("disconnected", 1);

    expect(call.items).toEqual([]);
    expect(call.topics).toBeNull();
  });

  it("dismisses and reassigns items through the api", async () => {
    const { call, api, rooms } = setup();
    const dismissItem = vi.fn(async () => undefined);
    const reassignItem = vi.fn(async () => undefined);

    Object.assign(api, { dismissItem, reassignItem });
    await call.connect(MEDIA);
    rooms[0]?.emit(
      "dataReceived",
      encode(itemWire("call_action_5", 5000, { kind: "action" })),
      undefined,
      undefined,
      "call.item",
    );

    await call.reassignItem("call_action_5", "member:self");
    await call.dismissItem("call_action_5");

    expect(reassignItem).toHaveBeenCalledWith("call_action_5", "member:self");
    expect(dismissItem).toHaveBeenCalledWith("call_action_5");
    expect(call.items[0]).toMatchObject({ status: "dismissed", ownerIdentity: "member:self" });
  });

  it("routes the still open list and do it runs and merges them with the live state", async () => {
    const { call, api, rooms } = setup();
    const live = deferred<CallLiveState | null>();

    vi.mocked(api.loadLive).mockReturnValueOnce(live.promise);
    const connecting = call.connect(MEDIA);

    await vi.waitFor(() => expect(api.loadLive).toHaveBeenCalled());
    const emit = (value: unknown, topic: string) =>
      rooms[0]?.emit("dataReceived", encode(value), undefined, undefined, topic);
    const item = {
      id: "q1",
      kind: "question",
      text: "Per seat or total?",
      sourceLabel: "Last call · Sep 3",
      permalink: null,
      memberId: null,
      coveredQuote: null,
      coveredSeq: null,
    };
    const doIt = {
      echoId: "echo-request",
      memberId: "m1",
      name: "Bruno",
      conversationId: "conversation-1",
      task: "Get the Q2 numbers",
      summary: null,
    };

    emit(
      {
        builtAt: "2026-09-20T10:00:00.000Z",
        items: [{ ...item, coveredAt: "2026-09-20T10:05:00.000Z" }],
      },
      "call.agenda",
    );
    emit(
      {
        ...doIt,
        state: "done",
        startedAt: "2026-09-20T10:01:00.000Z",
        finishedAt: "2026-09-20T10:03:00.000Z",
      },
      "call.doit",
    );
    live.resolve(
      liveState({
        agenda: {
          builtAt: Date.parse("2026-09-20T10:00:00.000Z"),
          items: [{ ...item, kind: "question", coveredAt: null }],
        },
        doIts: [
          {
            ...doIt,
            state: "running",
            startedAt: Date.parse("2026-09-20T10:01:00.000Z"),
            finishedAt: null,
          },
        ],
      }),
    );
    await connecting;

    expect(call.agenda?.items[0]?.coveredAt).toBe(Date.parse("2026-09-20T10:05:00.000Z"));
    expect(call.doIts.map(({ state }) => state)).toEqual(["done"]);
  });

  it("steps out, mutes, publishes the away time and comes back to a catch-up", async () => {
    const clock = { now: 60_000 };
    const { call, rooms, events } = setup(clock);

    await call.connect(MEDIA);
    const local = rooms[0]?.localParticipant;
    const emit = (value: unknown, topic: string) =>
      rooms[0]?.emit("dataReceived", encode(value), undefined, undefined, topic);

    emit({ state: "listening" }, "call.listener");
    call.stepOut(660_000);

    expect(call.away).toEqual({ untilMs: 660_000, sinceMs: 60_000 });
    expect(local?.setMicrophoneEnabled).toHaveBeenLastCalledWith(false);
    expect(local?.setCameraEnabled).toHaveBeenLastCalledWith(false);
    await vi.waitFor(() =>
      expect(local?.setAttributes).toHaveBeenCalledWith({ away_until: "660000" }),
    );

    emit(itemWire("before", 50_000), "call.item");
    emit(itemWire("while", 90_000), "call.item");
    emit(
      itemWire("mine", 120_000, {
        kind: "action",
        ownerIdentity: "member:self",
        ownerName: "Ada",
        ownerMemberId: "self",
      }),
      "call.item",
    );
    clock.now = 180_000;
    call.comeBack();

    expect(call.away).toBeNull();
    expect(call.returnedCatchUp?.lines.map(({ id }) => id)).toEqual(["mine", "while"]);
    expect(call.returnedCatchUp?.listened).toBe(true);
    await vi.waitFor(() =>
      expect(local?.setAttributes).toHaveBeenLastCalledWith({ away_until: "" }),
    );
    expect(events).toContainEqual({ type: "steppedOut", minutes: 10 });
    expect(events).toContainEqual({ type: "returned", awaySeconds: 120 });

    call.dismissCatchUp();
    expect(call.returnedCatchUp).toBeNull();
  });

  it("asks the api to nudge a member", async () => {
    const { call, api } = setup();

    await expect(call.nudge?.("m7")).resolves.toBe("sent");
    expect(api.nudge).toHaveBeenCalledWith("m7");
  });

  it("offers no nudge and loads no live state when the api has neither", async () => {
    const { sendChat, reactChat, loadChatHistory, connected } = createApi();
    const call = new CallRoom({
      factory: () => Promise.resolve(new FakeRoom() as unknown as Room),
      profiles: () => new Map(),
      api: { sendChat, reactChat, loadChatHistory, connected },
      selfKind: "external",
      noiseFilter: () => Promise.resolve(null),
    });

    await call.connect(MEDIA);

    expect(call.nudge).toBeUndefined();
    expect(call.phase).toBe("connected");
  });

  it("keeps the transcript and echoes across a rejoin and forgets the listener", async () => {
    const { call, rooms } = setup();

    await call.connect(MEDIA);
    const emit = (value: unknown, topic: string) =>
      rooms[0]?.emit("dataReceived", encode(value), undefined, undefined, topic);

    emit(segmentWire("s1"), "call.transcript.segment");
    emit(echoWire("e1"), "call.echo");
    emit({ state: "listening" }, "call.listener");
    rooms[0]?.emit("disconnected", 7);

    expect(call.listener).toBeNull();
    expect(call.transcript).toHaveLength(1);
    expect(call.echoes).toHaveLength(1);

    await call.rejoin(async () => ({ url: "wss://call-2", token: "token-2" }));

    expect(call.transcript).toHaveLength(1);
    expect(call.echoes).toHaveLength(1);
  });

  it("keeps LiveKit agents out of the participants", async () => {
    const { call, rooms } = setup();

    await call.connect(MEDIA);
    const [room] = rooms;
    const listener = new FakeParticipant("agent:call-1", "");

    listener.kind = 4;
    room?.remoteParticipants.set(listener.identity, listener);
    room?.emit("participantConnected", listener);

    expect(call.participants.map(({ identity }) => identity)).toEqual(["member:self"]);
  });

  it("reacts optimistically and rolls back when the api refuses", async () => {
    const { call, api, rooms } = setup();

    await call.connect(MEDIA);
    rooms[0]?.emit(
      "dataReceived",
      encode({
        id: "c1",
        participantId: "g1",
        kind: "guest",
        memberId: null,
        name: "Priya",
        image: null,
        imageTransformedAt: null,
        body: JSON.stringify(chatDoc("Hi")),
        createdAt: "2026-09-23T10:00:00.000Z",
        reactions: [],
        customEmoji: [],
      }),
      undefined,
      undefined,
      "call.chat",
    );
    vi.mocked(api.reactChat).mockRejectedValueOnce(new Error("offline"));

    const reacting = call.reactChat("c1", "👍");

    expect(call.chat[0]?.reactions).toHaveLength(1);
    await reacting;
    expect(api.reactChat).toHaveBeenCalledWith("c1", "👍");
    expect(call.chat[0]?.reactions).toEqual([]);
  });

  it("sends chat optimistically and confirms through the api", async () => {
    const { call, api } = setup();

    await call.connect(MEDIA);
    const sending = call.sendChat(chatDoc("Hello everyone"));

    expect(call.chat[0]).toMatchObject({ body: chatDoc("Hello everyone"), pending: true });
    await sending;
    expect(api.sendChat).toHaveBeenCalledWith(chatDoc("Hello everyone"));
    expect(call.chat.map(({ id }) => id)).toEqual(["server-1"]);
  });

  it("stamps its own chat with the participant the join grant named", async () => {
    const { call } = setup();

    await call.connect({ ...MEDIA, participantId: "participant-row-7" });
    const sending = call.sendChat(chatDoc("Hello from Rocicorp"));

    expect(call.chat[0]).toMatchObject({ participantId: "participant-row-7", pending: true });
    await sending;
  });

  it("tracks reconnection and audio playback", async () => {
    const { call, rooms, events } = setup();

    await call.connect(MEDIA);
    const [room] = rooms;

    room?.emit("reconnecting");
    expect(call.phase).toBe("reconnecting");
    room?.emit("reconnected");
    expect(call.phase).toBe("connected");
    expect(events).toContainEqual({
      type: "reconnectFinished",
      outcome: "reconnected",
      durationMs: 0,
    });

    room?.emit("audioPlaybackChanged", false);
    expect(call.canPlaybackAudio).toBe(false);
    await call.startAudio();
    expect(call.canPlaybackAudio).toBe(true);
    expect(events).toContainEqual({ type: "audioUnblocked" });
  });

  it("removes every listener and stops local tracks on disconnect", async () => {
    const { call, rooms, events } = setup();

    await call.connect(MEDIA);
    const [room] = rooms;
    const microphone = room?.localParticipant.trackPublications.get("microphone");

    expect(room?.listenerCount()).toBeGreaterThan(0);
    await call.disconnect("left");

    expect(room?.listenerCount()).toBe(0);
    expect(microphone?.track?.stop).toHaveBeenCalled();
    expect(room?.disconnect).toHaveBeenCalled();
    expect(call.phase).toBe("disconnected");
    expect(events.at(-1)).toMatchObject({ type: "left", reason: "left" });
  });

  it("maps server disconnect reasons", async () => {
    const { call, rooms } = setup();

    await call.connect(MEDIA);
    rooms[0]?.emit("disconnected", 4);

    expect(call.disconnectReason).toBe("removed");
    expect(call.phase).toBe("disconnected");
    expect(rooms[0]?.listenerCount()).toBe(0);
  });

  it("rejoins with fresh credentials after a join failure disconnect", async () => {
    const { call, rooms } = setup();

    await call.connect(MEDIA);
    rooms[0]?.emit("disconnected", 7);
    expect(call.disconnectReason).toBe("connection_lost");

    const fetchCredentials = vi.fn(async () => ({ url: "wss://call-2", token: "token-2" }));
    await call.rejoin(fetchCredentials);

    expect(fetchCredentials).toHaveBeenCalledTimes(1);
    expect(rooms).toHaveLength(2);
    expect(rooms[1]?.connect).toHaveBeenCalledWith("wss://call-2", "token-2");
    expect(call.phase).toBe("connected");
  });

  it("reports an unauthorized connect as a token failure", async () => {
    const { call, rooms } = setup();
    const failure = Object.assign(new Error("denied"), { status: 401 });

    await call.prepare("wss://call", "token-1");
    rooms[0]?.connect.mockRejectedValueOnce(failure);
    await call.connect(MEDIA);

    expect(call.phase).toBe("disconnected");
    expect(call.disconnectReason).toBe("token");
  });
});
