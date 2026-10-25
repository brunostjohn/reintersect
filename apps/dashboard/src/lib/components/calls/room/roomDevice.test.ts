import type { Room } from "livekit-client";
import type { CallParticipantView } from "$lib/components/calls/types";
import { describe, expect, it, type Mock, onTestFinished, vi } from "vitest";
import { CallRoomDevice, hasRemoteDevice } from "./roomDevice";

type RestartTrack = (options: { readonly echoCancellation: boolean }) => Promise<void>;

interface Restart {
  readonly done: Promise<void>;
  readonly settle: () => void;
}

const restart = (): Restart => {
  const handle: { settle: () => void } = { settle: () => undefined };
  const done = new Promise<void>((resolve) => {
    handle.settle = resolve;
  });

  return { done, settle: () => handle.settle() };
};

const fakeRoom = (restartTrack: RestartTrack) =>
  ({
    localParticipant: {
      trackPublications: new Map([["mic", { source: "microphone", audioTrack: { restartTrack } }]]),
    },
    getActiveDevice: () => "default",
  }) as unknown as Room;

const participant = (overrides: Partial<CallParticipantView>) =>
  ({
    identity: "member:grace",
    kind: "member",
    isLocal: false,
    ...overrides,
  }) as CallParticipantView;

const LOCAL = participant({ identity: "member:room", isLocal: true });
const REMOTE = participant({ identity: "member:grace" });

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const echoCalls = (restartTrack: Mock<RestartTrack>) =>
  restartTrack.mock.calls.map(([{ echoCancellation }]) => echoCancellation);

describe("hasRemoteDevice", () => {
  it("counts people on other devices and ignores this device, agents and voices", () => {
    expect(hasRemoteDevice([LOCAL])).toBe(false);
    expect(hasRemoteDevice([LOCAL, participant({ kind: "agent" })])).toBe(false);
    expect(hasRemoteDevice([LOCAL, participant({ kind: "voice" })])).toBe(false);
    expect(hasRemoteDevice([LOCAL, REMOTE])).toBe(true);
  });
});

describe("CallRoomDevice", () => {
  it("turns echo cancellation on once someone joins from another device", async () => {
    const restartTrack = vi.fn<RestartTrack>(() => Promise.resolve());
    const device = new CallRoomDevice({ enabled: true });

    device.sync(fakeRoom(restartTrack), [LOCAL, REMOTE]);
    await flush();

    expect(echoCalls(restartTrack)).toEqual([true]);
  });

  it("swaps in a capture with echo cancellation beside the live one instead of restarting", async () => {
    const next = { kind: "audio" };
    const getUserMedia = vi.fn(async () => ({ getAudioTracks: () => [next] }));
    const restartTrack = vi.fn<RestartTrack>(() => Promise.resolve());
    const replaceTrack = vi.fn(() => Promise.resolve());
    const room = {
      localParticipant: {
        trackPublications: new Map([
          ["mic", { source: "microphone", audioTrack: { restartTrack, replaceTrack } }],
        ]),
      },
      getActiveDevice: () => "default",
    } as unknown as Room;
    const device = new CallRoomDevice({ enabled: true });

    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });

    device.sync(room, [LOCAL, REMOTE]);
    await vi.waitFor(() => expect(replaceTrack).toHaveBeenCalledWith(next, false));

    expect(getUserMedia).toHaveBeenCalledWith({
      audio: expect.objectContaining({ echoCancellation: true, deviceId: { exact: "default" } }),
    });
    expect(restartTrack).not.toHaveBeenCalled();
  });

  it("never restarts the microphone when the room device is off", async () => {
    const restartTrack = vi.fn<RestartTrack>(() => Promise.resolve());
    const device = new CallRoomDevice({ enabled: false });

    device.sync(fakeRoom(restartTrack), [LOCAL, REMOTE]);
    await flush();

    expect(restartTrack).not.toHaveBeenCalled();
  });

  it("catches up with the latest participants once a restart settles", async () => {
    const first = restart();
    const restartTrack = vi
      .fn<RestartTrack>()
      .mockReturnValueOnce(first.done)
      .mockResolvedValue(undefined);
    const device = new CallRoomDevice({ enabled: true });
    const room = fakeRoom(restartTrack);

    device.sync(room, [LOCAL, REMOTE]);
    device.sync(room, [LOCAL]);
    await flush();

    expect(echoCalls(restartTrack)).toEqual([true]);

    first.settle();

    await vi.waitFor(() => expect(echoCalls(restartTrack)).toEqual([true, false]));
  });

  it("drops a restart that settles after a reset", async () => {
    const first = restart();
    const restartTrack = vi
      .fn<RestartTrack>()
      .mockReturnValueOnce(first.done)
      .mockResolvedValue(undefined);
    const device = new CallRoomDevice({ enabled: true });
    const room = fakeRoom(restartTrack);

    device.sync(room, [LOCAL, REMOTE]);
    device.reset();
    first.settle();
    await flush();

    expect(echoCalls(restartTrack)).toEqual([true]);

    device.sync(room, [LOCAL, REMOTE]);
    await flush();

    expect(echoCalls(restartTrack)).toEqual([true, true]);
  });
});
