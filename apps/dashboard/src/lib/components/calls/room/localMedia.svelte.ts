import type { Room } from "livekit-client";
import type { CallMediaChoice } from "$lib/components/calls/types";
import type { PreparedMicrophone } from "./roomMicrophone";
import type { CallDeviceError, CallDeviceKind, CallDevices } from "./types";
import { EMPTY_DEVICES, isPermissionError, listDevices } from "./devices";

interface CallLocalMediaOptions {
  readonly room: () => Room | null;
  readonly onChange: () => void;
}

const deviceConstraint = (deviceId: string | null) =>
  deviceId === null ? undefined : { deviceId };

const errorName = (error: unknown) => (error instanceof Error ? error.name : "Error");

export class CallLocalMedia {
  readonly #options: CallLocalMediaOptions;
  #devices = $state.raw<CallDevices>(EMPTY_DEVICES);
  #deviceError = $state.raw<CallDeviceError | null>(null);
  #choice: CallMediaChoice | null = null;

  constructor(options: CallLocalMediaOptions) {
    this.#options = options;
  }

  get devices() {
    return this.#devices;
  }

  get deviceError() {
    return this.#deviceError;
  }

  get choice() {
    return this.#choice;
  }

  async apply(media: CallMediaChoice, microphone?: PreparedMicrophone) {
    const speaker = media.deviceIds.audiooutput;

    this.#choice = media;

    await Promise.all([
      this.#guard("audioinput", async (room) => {
        if (media.mic && (await microphone?.publish(room))) return;

        microphone?.release();
        await room.localParticipant.setMicrophoneEnabled(
          media.mic,
          deviceConstraint(media.deviceIds.audioinput),
        );
      }),
      this.#guard("videoinput", (room) =>
        room.localParticipant.setCameraEnabled(
          media.cam,
          deviceConstraint(media.deviceIds.videoinput),
        ),
      ),
      speaker === null
        ? undefined
        : this.#guard("audiooutput", (room) => room.switchActiveDevice("audiooutput", speaker)),
    ]);
  }

  setMic(enabled: boolean) {
    return this.#guard("audioinput", async (room) => {
      await room.localParticipant.setMicrophoneEnabled(enabled);
      this.#remember({ mic: enabled });
    });
  }

  setCamera(enabled: boolean) {
    return this.#guard("videoinput", async (room) => {
      await room.localParticipant.setCameraEnabled(enabled);
      this.#remember({ cam: enabled });
    });
  }

  async toggleScreenShare() {
    const room = this.#options.room();

    if (room === null) return null;

    const enabled = !room.localParticipant.isScreenShareEnabled;

    try {
      await room.localParticipant.setScreenShareEnabled(enabled, { audio: true });
      return enabled;
    } catch (error) {
      if (!isPermissionError(error)) this.report(null, error);

      return null;
    } finally {
      this.#options.onChange();
    }
  }

  switchDevice(kind: CallDeviceKind, deviceId: string) {
    return this.#guard(kind, async (room) => {
      await room.switchActiveDevice(kind, deviceId);
      await this.refreshDevices();
    });
  }

  async refreshDevices() {
    const room = this.#options.room();

    this.#devices = await listDevices((kind) => room?.getActiveDevice(kind) ?? null).catch(
      () => this.#devices,
    );
  }

  report(kind: CallDeviceKind | null, error: unknown) {
    this.#deviceError = { kind, name: errorName(error) };
  }

  async #guard(kind: CallDeviceKind, operation: (room: Room) => Promise<unknown>) {
    const room = this.#options.room();

    if (room === null) return;

    try {
      await operation(room);
    } catch (error) {
      this.report(kind, error);
    }

    this.#options.onChange();
  }

  #remember(change: Partial<Pick<CallMediaChoice, "mic" | "cam">>) {
    if (this.#choice !== null) this.#choice = { ...this.#choice, ...change };
  }
}
