import type { LocalTrackPublication, Room } from "livekit-client";
import type { CallParticipantView } from "$lib/components/calls/types";
import { Array, Option } from "effect";
import { ROOM_DEVICE_CAPTURE } from "./roomFactory";

interface CallRoomDeviceOptions {
  readonly enabled: boolean;
}

interface EchoRequest {
  readonly room: Room;
  readonly remote: boolean;
}

export const isMicrophone = (publication: LocalTrackPublication) => {
  const source: string = publication.source;

  return source === "microphone";
};

export const hasRemoteDevice = (participants: readonly CallParticipantView[]) =>
  Array.some(participants, ({ isLocal, kind }) => !isLocal && kind !== "agent" && kind !== "voice");

interface EchoCapture {
  readonly deviceId: string | undefined;
  readonly echoCancellation: boolean;
}

const captureBeside = async ({ deviceId, echoCancellation }: EchoCapture) => {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      autoGainControl: false,
      noiseSuppression: false,
      echoCancellation,
      deviceId: deviceId === undefined ? undefined : { exact: deviceId },
    },
  });

  return stream.getAudioTracks().at(0) ?? null;
};

const restartEchoCancellation = async (room: Room, echoCancellation: boolean) => {
  const track = Option.getOrUndefined(
    Option.flatMapNullable(
      Array.findFirst([...room.localParticipant.trackPublications.values()], isMicrophone),
      ({ audioTrack }) => audioTrack,
    ),
  );

  if (track === undefined) return false;

  const deviceId = room.getActiveDevice("audioinput");
  const next = await captureBeside({ deviceId, echoCancellation }).catch(() => null);

  if (next === null)
    await track.restartTrack({ ...ROOM_DEVICE_CAPTURE, deviceId, echoCancellation });
  else await track.replaceTrack(next, false);

  return true;
};

export class CallRoomDevice {
  readonly #options: CallRoomDeviceOptions;
  #echoCancellation = false;
  #restarting = false;
  #latest: EchoRequest | null = null;
  #generation = 0;

  constructor(options: CallRoomDeviceOptions) {
    this.#options = options;
  }

  get enabled() {
    return this.#options.enabled;
  }

  sync(room: Room | null, participants: readonly CallParticipantView[]) {
    if (!this.#options.enabled || room === null) return;

    this.#latest = { room, remote: hasRemoteDevice(participants) };
    void this.#syncEcho();
  }

  reset() {
    this.#echoCancellation = false;
    this.#latest = null;
    this.#generation += 1;
  }

  async #syncEcho() {
    const request = this.#latest;

    if (this.#restarting || request === null || request.remote === this.#echoCancellation) return;

    const generation = this.#generation;
    this.#restarting = true;

    const applied = await restartEchoCancellation(request.room, request.remote).catch(() => false);

    this.#restarting = false;

    const current = generation === this.#generation;

    if (current && applied) this.#echoCancellation = request.remote;
    if (!current || this.#latest !== request) void this.#syncEcho();
  }
}
