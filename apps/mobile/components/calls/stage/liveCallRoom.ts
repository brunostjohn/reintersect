import type { DisconnectReason } from "livekit-client";
import type {
  CallDeviceKind,
  CallDisconnectReason,
  CallLeftVia,
  CallMediaChoice,
  LiveCallConnectOptions,
  LiveCallEvent,
  LiveCallSnapshot,
} from "@/components/calls/stage/types";
import { AndroidAudioTypePresets, AudioSession } from "@livekit/react-native";
import { LocalVideoTrack, Room, Track } from "livekit-client";
import { participantsOf } from "@/components/calls/stage/participantView";
import {
  bindRoomEvents,
  connectFailureReason,
  toDisconnectReason,
} from "@/components/calls/stage/roomEvents";

const LEFT_VIA: Record<CallDisconnectReason, CallLeftVia> = {
  left: "button",
  removed: "removed",
  ended: "ended_by_host",
  duplicate_identity: "connection_lost",
  connection_lost: "connection_lost",
  token: "connection_lost",
  unknown: "connection_lost",
};

const INITIAL_SNAPSHOT: LiveCallSnapshot = {
  phase: "idle",
  disconnectReason: null,
  joinedAtMs: null,
  participants: [],
  facing: "user",
};

const startAudio = async () => {
  await AudioSession.configureAudio({
    android: { audioTypeOptions: AndroidAudioTypePresets.communication },
    ios: { defaultOutput: "speaker" },
  });
  await AudioSession.startAudioSession();
};

export class LiveCallRoom {
  readonly #onEvent: (event: LiveCallEvent) => void;
  readonly #memberWorkspace: string | null;
  readonly #listeners = new Set<() => void>();
  #room: Room | null = null;
  #unbind: (() => void) | null = null;
  #snapshot = INITIAL_SNAPSHOT;
  #choice: CallMediaChoice = { mic: true, cam: true };
  #leaveVia: CallLeftVia | null = null;
  #reconnectingSince: number | null = null;
  #joined = false;
  #audioActive = false;

  constructor(onEvent: (event: LiveCallEvent) => void, memberWorkspace: string | null = null) {
    this.#onEvent = onEvent;
    this.#memberWorkspace = memberWorkspace;
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  };

  getSnapshot = () => this.#snapshot;

  get choice() {
    return this.#choice;
  }

  async connect({ url, token, mic, cam }: LiveCallConnectOptions) {
    await this.#disconnect("left", "navigation");

    const room = new Room({ adaptiveStream: { pixelDensity: "screen" }, dynacast: true });

    this.#room = room;
    this.#choice = { mic, cam };
    this.#update({ phase: "connecting", disconnectReason: null });

    try {
      await this.#activateAudio();

      if (this.#room !== room) {
        await AudioSession.stopAudioSession().catch(() => undefined);
        return null;
      }

      await room.connect(url, token);
    } catch (error) {
      if (this.#room !== room) return null;

      await this.#release(room);
      this.#update({ phase: "disconnected", disconnectReason: connectFailureReason(error) });
      return null;
    }

    if (this.#room !== room) {
      await room.disconnect(true);
      return null;
    }

    this.#unbind = bindRoomEvents(room, {
      refresh: () => this.#refresh(),
      reconnecting: () => this.#reconnecting(),
      reconnected: () => this.#reconnected(),
      disconnected: (reason) => this.#dropped(reason),
    });
    this.#joined = true;
    this.#update({ phase: "connected", joinedAtMs: Date.now(), facing: "user" });
    this.#refresh();
    this.#onEvent({ type: "joined", participantCount: this.#snapshot.participants.length });

    await Promise.all([
      this.#guard("microphone", (current) => current.localParticipant.setMicrophoneEnabled(mic)),
      this.#guard("camera", (current) =>
        current.localParticipant.setCameraEnabled(cam, { facingMode: "user" }),
      ),
    ]);

    return room.localParticipant.sid;
  }

  leave = (via: CallLeftVia) => this.#disconnect("left", via);

  endForEveryone = async (request: () => Promise<boolean>, lastMember: boolean) => {
    if (this.#room === null) return false;

    const via = lastMember ? "ended_as_last_member" : null;

    this.#leaveVia = via;

    if (!(await request())) {
      this.#leaveVia = null;
      return false;
    }

    await this.#disconnect("ended", via);
    return true;
  };

  destroy = () => this.#disconnect("left", "navigation");

  toggleMic = () =>
    this.#guard("microphone", async (room) => {
      const mic = !room.localParticipant.isMicrophoneEnabled;

      await room.localParticipant.setMicrophoneEnabled(mic);
      this.#choice = { ...this.#choice, mic };
    });

  toggleCamera = () =>
    this.#guard("camera", async (room) => {
      const cam = !room.localParticipant.isCameraEnabled;

      await room.localParticipant.setCameraEnabled(cam, { facingMode: this.#snapshot.facing });
      this.#choice = { ...this.#choice, cam };
    });

  flipCamera = () =>
    this.#guard("camera", async (room) => {
      const track = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
      const facing = this.#snapshot.facing === "user" ? "environment" : "user";

      if (!(track instanceof LocalVideoTrack)) return;

      await track.restartTrack({ facingMode: facing });
      this.#update({ facing });
    });

  async #guard(kind: CallDeviceKind, operation: (room: Room) => Promise<unknown>) {
    const room = this.#room;

    if (room === null) return;

    try {
      await operation(room);
    } catch {
      this.#onEvent({ type: "deviceError", kind });
    }

    this.#refresh();
  }

  async #disconnect(reason: CallDisconnectReason, via: CallLeftVia | null) {
    const room = this.#room;

    if (room === null) return;

    this.#leaveVia = via;
    await this.#release(room);
    await room.disconnect(true);
    this.#finish(reason);
  }

  #dropped(reason: DisconnectReason | undefined) {
    const room = this.#room;

    if (room === null) return;

    void this.#release(room).then(() => this.#finish(toDisconnectReason(reason)));
  }

  #reconnecting() {
    this.#reconnectingSince = Date.now();
    this.#update({ phase: "reconnecting" });
  }

  #reconnected() {
    this.#settleReconnect("recovered");
    this.#update({ phase: "connected" });
    this.#refresh();
  }

  #settleReconnect(outcome: "recovered" | "dropped") {
    const since = this.#reconnectingSince;

    this.#reconnectingSince = null;

    if (since !== null) {
      this.#onEvent({ type: "reconnectFinished", outcome, durationMs: Date.now() - since });
    }
  }

  async #release(room: Room) {
    if (this.#room === room) this.#room = null;

    this.#unbind?.();
    this.#unbind = null;

    if (!this.#audioActive) return;

    this.#audioActive = false;
    await AudioSession.stopAudioSession().catch(() => undefined);
  }

  async #activateAudio() {
    if (this.#audioActive) return;

    this.#audioActive = true;
    await startAudio();
  }

  #finish(reason: CallDisconnectReason) {
    const joinedAt = this.#snapshot.joinedAtMs;
    const via = this.#leaveVia ?? LEFT_VIA[reason];

    this.#settleReconnect("dropped");
    this.#leaveVia = null;
    this.#update({
      phase: reason === "ended" ? "ended" : "disconnected",
      disconnectReason: reason,
      participants: [],
    });

    if (!this.#joined) return;

    this.#joined = false;
    this.#onEvent({
      type: "left",
      via,
      durationMs: joinedAt === null ? 0 : Date.now() - joinedAt,
    });
  }

  #refresh() {
    const room = this.#room;

    this.#update({
      participants: room === null ? [] : participantsOf(room, this.#memberWorkspace),
    });
  }

  #update(patch: Partial<LiveCallSnapshot>) {
    this.#snapshot = { ...this.#snapshot, ...patch };

    for (const listener of this.#listeners) listener();
  }
}
