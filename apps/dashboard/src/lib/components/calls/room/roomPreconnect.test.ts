import type { LocalAudioTrack, Room } from "livekit-client";
import type { PreconnectApi, PreconnectCapture, PreconnectRecording } from "./types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deliverPreconnect, markPreconnect } from "./roomPreconnect";

type Handler = (...args: ReadonlyArray<unknown>) => void;

interface FakeRemote {
  readonly identity: string;
  readonly isActive: boolean;
}

const fakeTrack = (roundTripTime?: number) =>
  ({
    getSenderStats: vi.fn(() => Promise.resolve({ type: "audio", roundTripTime })),
  }) as unknown as LocalAudioTrack;

const TRACK = fakeTrack(0.12);

const LISTENER = { identity: "agent:call-1" };

const PERSON = { identity: "member:grace" };

const fakeRoom = (present: ReadonlyArray<FakeRemote> = []) => {
  const handlers = new Map<string, Set<Handler>>();
  const room = {
    remoteParticipants: new Map(present.map((remote) => [remote.identity, remote])),
    on: (event: string, handler: Handler) => {
      handlers.set(event, (handlers.get(event) ?? new Set()).add(handler));
    },
    off: (event: string, handler: Handler) => {
      handlers.get(event)?.delete(handler);
    },
  };
  const emit = (event: string, ...args: ReadonlyArray<unknown>) => {
    for (const handler of handlers.get(event) ?? []) handler(...args);
  };
  const listening = () =>
    Array.from(handlers.values()).reduce((total, registered) => total + registered.size, 0);

  return { room: room as unknown as Room, emit, listening };
};

const recording = (capture: PreconnectCapture | null, recorded = true) => {
  const discard = vi.fn();
  const finish = vi.fn(() => Promise.resolve(capture));
  const isRecording = vi.fn(() => recorded);

  return {
    recording: { isRecording, finish, discard } satisfies PreconnectRecording,
    finish,
    discard,
  };
};

const fakeApi = ({ start = () => Promise.resolve(), upload = () => Promise.resolve() } = {}) => {
  const api = { start: vi.fn(start), upload: vi.fn(upload) };

  return api satisfies PreconnectApi;
};

const CAPTURE: PreconnectCapture = { pcm: Int16Array.from([1, -2, 3, -4]), durationMs: 6200 };

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const listenerSubscribes = (fake: ReturnType<typeof fakeRoom>, track = TRACK) => {
  fake.emit("localTrackSubscribed", { track, trackSid: "TR_room" });
  fake.emit("participantActive", LISTENER);
};

describe("markPreconnect", () => {
  it("marks a recording that is still running and hands back the api", async () => {
    const held = recording(CAPTURE);
    const api = fakeApi();

    await expect(markPreconnect({ recording: held.recording, api })).resolves.toBe(api);
    expect(api.start).toHaveBeenCalledTimes(1);
  });

  it("marks nothing when there is no recording or no member call api", async () => {
    const none = recording(null, false);
    const api = fakeApi();

    await expect(markPreconnect({ recording: none.recording, api })).resolves.toBeUndefined();
    await expect(
      markPreconnect({ recording: recording(CAPTURE).recording, api: undefined }),
    ).resolves.toBeUndefined();
    expect(api.start).not.toHaveBeenCalled();
  });

  it("keeps the api for the upload when the marker fails", async () => {
    const held = recording(CAPTURE);
    const api = fakeApi({ start: () => Promise.reject(new Error("503")) });

    await expect(markPreconnect({ recording: held.recording, api })).resolves.toBe(api);
  });
});

describe("deliverPreconnect", () => {
  const clock = { now: 1000 };

  beforeEach(() => {
    clock.now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => clock.now);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("cuts what it kept recording after the listener subscribed", async () => {
    const fake = fakeRoom();
    const held = recording({
      pcm: Int16Array.from({ length: 48 }, (_, index) => index),
      durationMs: 6200,
    });
    const api = fakeApi();

    deliverPreconnect({
      room: fake.room,
      track: TRACK,
      recording: held.recording,
      marked: Promise.resolve(api),
    });
    await flush();
    fake.emit("localTrackSubscribed", { track: TRACK, trackSid: "TR_room" });
    clock.now = 1002;
    fake.emit("participantActive", LISTENER);
    await flush();

    expect(api.upload).toHaveBeenCalledWith({
      pcm: Int16Array.from({ length: 16 }, (_, index) => index),
      durationMs: 6198,
      rttMs: 120,
    });
  });

  it("keeps recording until the listener has subscribed to the microphone", async () => {
    const fake = fakeRoom();
    const held = recording(CAPTURE);
    const api = fakeApi();

    deliverPreconnect({
      room: fake.room,
      track: TRACK,
      recording: held.recording,
      marked: Promise.resolve(api),
    });
    await flush();

    expect(held.finish).not.toHaveBeenCalled();
    expect(api.upload).not.toHaveBeenCalled();
  });

  it("uploads what the room heard once the listener subscribes to the microphone", async () => {
    const fake = fakeRoom();
    const held = recording(CAPTURE);
    const api = fakeApi();

    deliverPreconnect({
      room: fake.room,
      track: TRACK,
      recording: held.recording,
      marked: Promise.resolve(api),
    });
    await flush();
    listenerSubscribes(fake);
    await flush();

    expect(held.finish).toHaveBeenCalledTimes(1);
    expect(api.upload).toHaveBeenCalledWith({ ...CAPTURE, rttMs: 120 });
    expect(api.start).not.toHaveBeenCalled();
    expect(held.discard).toHaveBeenCalled();
    expect(fake.listening()).toBe(0);
  });

  it("keeps recording when a person subscribes first and stops once the listener joins", async () => {
    const fake = fakeRoom();
    const held = recording(CAPTURE);
    const api = fakeApi();

    deliverPreconnect({
      room: fake.room,
      track: TRACK,
      recording: held.recording,
      marked: Promise.resolve(api),
    });
    fake.emit("localTrackSubscribed", { track: TRACK, trackSid: "TR_room" });
    fake.emit("participantActive", PERSON);
    await flush();

    expect(held.finish).not.toHaveBeenCalled();

    fake.emit("participantActive", LISTENER);
    await flush();

    expect(held.finish).toHaveBeenCalledTimes(1);
    expect(api.upload).toHaveBeenCalledTimes(1);
  });

  it("stops at the subscription when the listener is already in the room", async () => {
    const fake = fakeRoom([{ ...LISTENER, isActive: true }]);
    const held = recording(CAPTURE);
    const api = fakeApi();

    deliverPreconnect({
      room: fake.room,
      track: TRACK,
      recording: held.recording,
      marked: Promise.resolve(api),
    });
    fake.emit("localTrackSubscribed", { track: TRACK, trackSid: "TR_room" });
    await flush();

    expect(held.finish).toHaveBeenCalledTimes(1);
    expect(api.upload).toHaveBeenCalledTimes(1);
  });

  it("waits for the marker before it uploads a recording that finished first", async () => {
    const fake = fakeRoom();
    const held = recording(CAPTURE);
    const marked = Promise.withResolvers<PreconnectApi | undefined>();
    const api = fakeApi();

    deliverPreconnect({
      room: fake.room,
      track: TRACK,
      recording: held.recording,
      marked: marked.promise,
    });
    listenerSubscribes(fake);
    await flush();

    expect(held.finish).toHaveBeenCalled();
    expect(api.upload).not.toHaveBeenCalled();

    marked.resolve(api);
    await flush();

    expect(api.upload).toHaveBeenCalledTimes(1);
  });

  it("uploads with no trim when the round trip isn't known yet", async () => {
    const fake = fakeRoom();
    const track = fakeTrack();
    const held = recording(CAPTURE);
    const api = fakeApi();

    deliverPreconnect({
      room: fake.room,
      track,
      recording: held.recording,
      marked: Promise.resolve(api),
    });
    listenerSubscribes(fake, track);
    await flush();

    expect(api.upload).toHaveBeenCalledWith({ ...CAPTURE, rttMs: 0 });
  });

  it("ignores a subscription to another track", async () => {
    const fake = fakeRoom();
    const held = recording(CAPTURE);
    const api = fakeApi();

    deliverPreconnect({
      room: fake.room,
      track: TRACK,
      recording: held.recording,
      marked: Promise.resolve(api),
    });
    fake.emit("localTrackSubscribed", { track: {}, trackSid: "TR_other" });
    fake.emit("participantActive", LISTENER);
    await flush();

    expect(held.finish).not.toHaveBeenCalled();
    expect(api.upload).not.toHaveBeenCalled();
  });

  it("drops the recording when the room disconnects before the listener subscribes", async () => {
    const fake = fakeRoom();
    const held = recording(CAPTURE);
    const api = fakeApi();

    deliverPreconnect({
      room: fake.room,
      track: TRACK,
      recording: held.recording,
      marked: Promise.resolve(api),
    });
    fake.emit("disconnected");
    await flush();

    expect(held.finish).not.toHaveBeenCalled();
    expect(held.discard).toHaveBeenCalled();
    expect(api.upload).not.toHaveBeenCalled();
    expect(fake.listening()).toBe(0);
  });

  it("drops the recording when publishing is cancelled", async () => {
    const fake = fakeRoom();
    const held = recording(CAPTURE);
    const api = fakeApi();

    const cancel = deliverPreconnect({
      room: fake.room,
      track: TRACK,
      recording: held.recording,
      marked: Promise.resolve(api),
    });

    cancel();
    await flush();
    listenerSubscribes(fake);
    await flush();

    expect(held.discard).toHaveBeenCalled();
    expect(api.upload).not.toHaveBeenCalled();
  });

  it("uploads nothing when the recording came back empty", async () => {
    const fake = fakeRoom();
    const held = recording(null);
    const api = fakeApi();

    deliverPreconnect({
      room: fake.room,
      track: TRACK,
      recording: held.recording,
      marked: Promise.resolve(api),
    });
    listenerSubscribes(fake);
    await flush();

    expect(held.finish).toHaveBeenCalled();
    expect(api.upload).not.toHaveBeenCalled();
  });

  it("still uploads a good recording when the marker failed", async () => {
    const fake = fakeRoom();
    const held = recording(CAPTURE);
    const api = fakeApi({ start: () => Promise.reject(new Error("403")) });

    deliverPreconnect({
      room: fake.room,
      track: TRACK,
      recording: held.recording,
      marked: markPreconnect({ recording: held.recording, api }),
    });
    listenerSubscribes(fake);
    await flush();

    expect(api.start).toHaveBeenCalledTimes(1);
    expect(api.upload).toHaveBeenCalledWith({ ...CAPTURE, rttMs: 120 });
  });

  it("drops the recording quietly when the upload fails", async () => {
    const fake = fakeRoom();
    const held = recording(CAPTURE);
    const api = fakeApi({ upload: () => Promise.reject(new Error("503")) });

    deliverPreconnect({
      room: fake.room,
      track: TRACK,
      recording: held.recording,
      marked: Promise.resolve(api),
    });
    listenerSubscribes(fake);
    await flush();

    expect(api.upload).toHaveBeenCalledTimes(1);
    expect(held.discard).toHaveBeenCalled();
    expect(fake.listening()).toBe(0);
  });

  it("never uploads for a room without the member call api", async () => {
    const fake = fakeRoom();
    const held = recording(CAPTURE);

    deliverPreconnect({
      room: fake.room,
      track: TRACK,
      recording: held.recording,
      marked: Promise.resolve(undefined),
    });
    listenerSubscribes(fake);
    await flush();

    expect(held.finish).toHaveBeenCalled();
    expect(held.discard).toHaveBeenCalled();
    expect(fake.listening()).toBe(0);
  });
});
