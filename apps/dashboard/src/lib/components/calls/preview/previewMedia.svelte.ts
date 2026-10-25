import type { CallDeviceKind, CallDevices } from "$lib/components/calls/room/types";
import type { CallDeviceIds, CallMediaChoice } from "$lib/components/calls/types";
import { EMPTY_DEVICES, listDevices } from "$lib/components/calls/room/devices";

type MediaSource = Pick<MediaDevices, "getUserMedia">;

type MediaKind = "audio" | "video";

interface PreviewMediaOptions {
  readonly initial: CallMediaChoice;
  readonly mediaDevices?: MediaSource;
}

const MEDIA_KINDS: readonly MediaKind[] = ["audio", "video"];

const constraint = (enabled: boolean, deviceId: string | null) => {
  if (!enabled) return false;

  return deviceId === null ? true : { deviceId: { exact: deviceId } };
};

const kindConstraint = (choice: CallMediaChoice, kind: MediaKind) =>
  kind === "audio"
    ? constraint(choice.mic, choice.deviceIds.audioinput)
    : constraint(choice.cam, choice.deviceIds.videoinput);

const kindChanged = (previous: CallMediaChoice, next: CallMediaChoice, kind: MediaKind) =>
  JSON.stringify(kindConstraint(previous, kind)) !== JSON.stringify(kindConstraint(next, kind));

const kindTracks = (stream: MediaStream, kind: MediaKind) =>
  kind === "audio" ? stream.getAudioTracks() : stream.getVideoTracks();

const stopStream = (stream: MediaStream | null) => {
  for (const track of stream?.getTracks() ?? []) track.stop();
};

export class PreviewMedia {
  readonly #source: MediaSource | undefined;
  readonly #generations: Record<MediaKind, number> = { audio: 0, video: 0 };
  #streams = $state.raw<Record<MediaKind, MediaStream | null>>({ audio: null, video: null });
  #devices = $state.raw<CallDevices>(EMPTY_DEVICES);
  #choice = $state.raw<CallMediaChoice>({
    mic: true,
    cam: true,
    deviceIds: EMPTY_DEVICES.active,
  });
  #permissionDenied = $state(false);
  #destroyed = false;

  constructor(options: PreviewMediaOptions) {
    this.#choice = options.initial;
    this.#source =
      options.mediaDevices ??
      (typeof navigator === "undefined" ? undefined : navigator.mediaDevices);
  }

  get stream() {
    return this.#streams.video;
  }

  get devices() {
    return this.#devices;
  }

  get choice() {
    return this.#choice;
  }

  get permissionDenied() {
    return this.#permissionDenied;
  }

  async update(choice: CallMediaChoice) {
    const previous = this.#choice;

    this.#choice = choice;

    const changed = MEDIA_KINDS.filter((kind) => kindChanged(previous, choice, kind));

    if (changed.length > 0) await this.#acquire(changed);
  }

  async selectDevice(kind: CallDeviceKind, deviceId: string) {
    const deviceIds: CallDeviceIds = { ...this.#choice.deviceIds, [kind]: deviceId };

    await this.update({ ...this.#choice, deviceIds });
  }

  start() {
    return this.#acquire(MEDIA_KINDS);
  }

  stop() {
    this.#release("audio");
    this.#release("video");
  }

  destroy() {
    if (this.#destroyed) return;

    this.#destroyed = true;
    stopStream(this.#streams.audio);
    stopStream(this.#streams.video);
    this.#streams = { audio: null, video: null };
  }

  async #acquire(kinds: readonly MediaKind[]) {
    if (this.#destroyed) return;

    const tickets = new Map(kinds.map((kind) => [kind, this.#release(kind)]));
    const audio = kinds.includes("audio") ? kindConstraint(this.#choice, "audio") : false;
    const video = kinds.includes("video") ? kindConstraint(this.#choice, "video") : false;

    if (this.#source === undefined || !(audio || video)) return;

    try {
      const acquired = await this.#source.getUserMedia({ audio, video });

      for (const kind of kinds) this.#adopt(kind, tickets.get(kind), kindTracks(acquired, kind));

      this.#permissionDenied = false;
    } catch (error) {
      this.#permissionDenied = error instanceof Error && error.name === "NotAllowedError";
    }

    this.#devices = await listDevices((kind) => this.#choice.deviceIds[kind]).catch(
      () => this.#devices,
    );
  }

  #release(kind: MediaKind) {
    this.#generations[kind] += 1;
    stopStream(this.#streams[kind]);
    this.#streams = { ...this.#streams, [kind]: null };

    return this.#generations[kind];
  }

  #adopt(kind: MediaKind, ticket: number | undefined, tracks: readonly MediaStreamTrack[]) {
    if (this.#destroyed || ticket !== this.#generations[kind]) {
      for (const track of tracks) track.stop();
      return;
    }

    this.#streams = {
      ...this.#streams,
      [kind]: tracks.length > 0 ? new MediaStream([...tracks]) : null,
    };
  }
}
