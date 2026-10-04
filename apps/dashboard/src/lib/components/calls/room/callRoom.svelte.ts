import type { JSONContent } from "@tiptap/core";
import type { Room } from "livekit-client";
import type {
  CallConnectOptions,
  CallCredentials,
  CallDeviceKind,
  CallDisconnectReason,
  CallPhase,
  CallRoomView,
  CallSystemNotice,
} from "$lib/components/calls/types";
import type { CallRoomOptions } from "./types";
import { CallAway } from "./awayState.svelte";
import { chatAuthorOf } from "./callChat";
import { CallChatStore } from "./callChatStore.svelte";
import { CallLiveStore } from "./callLiveStore.svelte";
import { CallRoster } from "./callRoster.svelte";
import { detectCapabilities, EMPTY_DEVICES } from "./devices";
import { CallLocalMedia } from "./localMedia.svelte";
import { CallNoiseFilter } from "./noiseFilter.svelte";
import { ReconnectClock } from "./reconnectClock";
import { bindRoomEvents } from "./roomEvents";
import { loadKrispNoiseFilter } from "./roomFactory";
import {
  connectFailureReason,
  decodeSystemPayload,
  LISTENER_TOPIC,
  SYSTEM_TOPIC,
  toCallDisconnectReason,
} from "./roomSignals";

export class CallRoom implements CallRoomView {
  readonly #options: CallRoomOptions;
  readonly #now: () => number;
  readonly #chat: CallChatStore;
  readonly #media: CallLocalMedia;
  readonly #noiseFilter: CallNoiseFilter;
  readonly #live: CallLiveStore;
  readonly #roster: CallRoster;
  readonly #away: CallAway;
  readonly #reconnect: ReconnectClock;
  #room = $state.raw<Room | null>(null);
  #phase = $state<CallPhase>("idle");
  #canPlaybackAudio = $state(true);
  #disconnectReason = $state<CallDisconnectReason | null>(null);
  #joinedAtMs = $state<number | null>(null);
  #participantId = $state<string>();
  #systemNotice = $state.raw<CallSystemNotice | null>(null);
  #unbind: (() => void) | null = null;

  readonly #capabilities = $derived.by(() => detectCapabilities(this.#noiseFilter.supported));

  constructor(options: CallRoomOptions) {
    this.#options = options;
    this.#now = options.now ?? Date.now;
    this.#noiseFilter = new CallNoiseFilter(options.noiseFilter ?? loadKrispNoiseFilter);
    this.#live = new CallLiveStore({ api: options.api, participants: () => this.participants });
    this.#roster = new CallRoster({
      profiles: options.profiles,
      noiseFilter: () => this.#noiseFilter.state,
      memberWorkspace: options.memberWorkspace,
    });
    this.#media = new CallLocalMedia({ room: () => this.#room, onChange: () => this.#refresh() });
    this.#chat = new CallChatStore({
      api: options.api,
      now: this.#now,
      author: () =>
        chatAuthorOf({
          identity: this.#roster.local.identity,
          participantId: this.#participantId,
          self: this.#roster.self,
        }),
      identity: () => this.#roster.local.identity,
      perspective: () => this.#roster.perspective,
    });
    this.#away = new CallAway({
      room: () => this.#room,
      live: this.#live,
      now: this.#now,
      selfIdentity: () => this.#roster.local.identity,
      timelineOriginMs: options.timelineOriginMs ?? (() => null),
      mute: () => Promise.all([this.#media.setMic(false), this.#media.setCamera(false)]),
      onEvent: options.onEvent,
    });
    this.#reconnect = new ReconnectClock({ now: this.#now, onEvent: options.onEvent });
  }

  get phase() {
    return this.#phase;
  }

  get participants() {
    return this.#roster.participants;
  }

  get local() {
    return this.#roster.local;
  }

  get devices() {
    return this.#media.devices;
  }

  get chat() {
    return this.#chat.messages;
  }

  get screenShare() {
    return this.#roster.screenShare;
  }

  get pinnedIdentity() {
    return this.#roster.pinnedIdentity;
  }

  get canPlaybackAudio() {
    return this.#canPlaybackAudio;
  }

  get connectionQuality() {
    return this.#roster.self?.quality ?? "good";
  }

  get disconnectReason() {
    return this.#disconnectReason;
  }

  get joinedAtMs() {
    return this.#joinedAtMs;
  }

  get systemNotice() {
    return this.#systemNotice;
  }

  get deviceError() {
    return this.#media.deviceError;
  }

  get capabilities() {
    return this.#capabilities;
  }

  get transcript() {
    return this.#live.transcript;
  }

  get echoes() {
    return this.#live.echoes;
  }

  get listener() {
    return this.#live.listener;
  }

  get seededEchoIds() {
    return this.#live.seededEchoIds;
  }

  get headline() {
    return this.#live.headline;
  }

  get moments() {
    return this.#live.moments;
  }

  get agenda() {
    return this.#live.agenda;
  }

  get doIts() {
    return this.#live.doIts;
  }

  get items() {
    return this.#live.items;
  }

  get topics() {
    return this.#live.topics;
  }

  get offRecord() {
    return this.#live.offRecord;
  }

  get timelineOriginMs() {
    return this.#options.timelineOriginMs?.() ?? null;
  }

  get away() {
    return this.#away.away;
  }

  get returnedCatchUp() {
    return this.#away.returnedCatchUp;
  }

  async prepare(url: string, token: string) {
    const room = await this.#ensureRoom();

    await room.prepareConnection(url, token).catch(() => undefined);
  }

  async connect(options: CallConnectOptions) {
    this.#phase = "connecting";
    this.#disconnectReason = null;
    this.#participantId = options.participantId;

    const room = await this.#ensureRoom();
    this.#listen(room);

    try {
      await room.connect(options.url, options.token);
    } catch (error) {
      this.#teardown();
      this.#disconnectReason = connectFailureReason(error);
      this.#phase = "disconnected";
      return;
    }

    this.#phase = "connected";
    this.#joinedAtMs = this.#now();
    this.#canPlaybackAudio = room.canPlaybackAudio;
    this.#refresh();
    this.#options.onEvent?.({ type: "joined", participantCount: this.#roster.participants.length });

    await Promise.all([
      this.#media.apply(options),
      this.#options.api.connected(room.localParticipant.sid).catch(() => undefined),
      this.#chat.loadHistory(),
      this.#live.load(),
      this.#noiseFilter.detect(),
    ]);
    await this.#media.refreshDevices();
  }

  async disconnect(reason: CallDisconnectReason) {
    const room = this.#room;

    this.#teardown();
    await room?.disconnect(true);
    this.#finish(reason);
  }

  async rejoin(fetchCredentials: () => Promise<CallCredentials>) {
    const previous = this.#room;
    const media = this.#media.choice ?? { mic: true, cam: true, deviceIds: EMPTY_DEVICES.active };

    this.#teardown();
    await previous?.disconnect(true);
    this.#phase = "connecting";

    try {
      const credentials = await fetchCredentials();
      await this.connect({ ...media, ...credentials });
    } catch {
      this.#disconnectReason = "token";
      this.#phase = "disconnected";
    }
  }

  toggleMic = () => this.#media.setMic(!this.#roster.local.micEnabled);

  toggleCamera = () => this.#media.setCamera(!this.#roster.local.camEnabled);

  toggleScreenShare = async () => {
    const enabled = await this.#media.toggleScreenShare();

    if (enabled !== null) this.#options.onEvent?.({ type: "screenShareToggled", enabled });
  };

  switchDevice = (kind: CallDeviceKind, deviceId: string) =>
    this.#media.switchDevice(kind, deviceId);

  startAudio = async () => {
    const room = this.#room;

    if (room === null) return;

    await room.startAudio().catch(() => undefined);
    this.#canPlaybackAudio = room.canPlaybackAudio;

    if (room.canPlaybackAudio) this.#options.onEvent?.({ type: "audioUnblocked" });
  };

  pin = (identity: string | null) => this.#roster.pin(identity);

  sendChat = (body: JSONContent) => this.#chat.send(body);

  retryChat = (id: string) => this.#chat.retry(id);

  reactChat: CallRoomView["reactChat"] = (id, emoji) => this.#chat.react(id, emoji);

  setNoiseFilter = (on: boolean) => this.#noiseFilter.set(on, this.#room);

  dismissSystemNotice = () => {
    this.#systemNotice = null;
  };

  stepOut = (untilMs: number) => this.#away.stepOut(untilMs);

  comeBack = () => this.#away.comeBack();

  dismissCatchUp = () => this.#away.dismissCatchUp();

  get nudge() {
    return this.#options.api.nudge;
  }

  setOffRecord = async (offRecord: boolean) => this.#options.api.setOffRecord?.(offRecord);

  dismissItem = (itemId: string) => this.#live.dismissItem(itemId);

  reassignItem = (itemId: string, identity: string) => this.#live.reassignItem(itemId, identity);

  async #ensureRoom() {
    const existing = this.#room;

    if (existing !== null) return existing;

    const room = await this.#options.factory();
    this.#room = room;

    return room;
  }

  #listen(room: Room) {
    this.#unbind = bindRoomEvents(room, {
      refresh: () => this.#refresh(),
      localPublished: (publication) => {
        this.#refresh();
        void this.#noiseFilter.attach(publication);
      },
      reconnecting: () => {
        this.#reconnect.start();
        this.#phase = "reconnecting";
      },
      reconnected: () => {
        this.#phase = "connected";
        this.#reconnect.finish("reconnected");
        this.#refresh();
      },
      disconnected: (reason) => {
        this.#teardown();
        this.#finish(toCallDisconnectReason(reason));
      },
      devicesChanged: () => void this.#media.refreshDevices(),
      deviceError: (error, kind) => this.#media.report(kind ?? null, error),
      playbackChanged: (playing) => {
        this.#canPlaybackAudio = playing;
      },
      data: (payload, topic) => this.#onData(payload, topic),
    });
  }

  #onData(payload: Uint8Array, topic: string | undefined) {
    if (topic === SYSTEM_TOPIC) {
      this.#systemNotice = decodeSystemPayload(payload) ?? this.#systemNotice;
    }

    this.#chat.receive(payload, topic);
    this.#live.receive(payload, topic);

    if (topic === LISTENER_TOPIC) this.#away.noteListener();
  }

  #refresh() {
    this.#roster.refresh(this.#room);
  }

  #teardown() {
    const room = this.#room;

    this.#unbind?.();

    for (const publication of room?.localParticipant.trackPublications.values() ?? []) {
      publication.track?.stop();
    }

    this.#unbind = null;
    this.#noiseFilter.reset();
    this.#away.reset();
    this.#room = null;
    this.#roster.refresh(null);
    this.#live.forgetRoom();
  }

  #finish(reason: CallDisconnectReason) {
    const joinedAt = this.#joinedAtMs;

    if (this.#phase === "reconnecting") this.#reconnect.finish("failed");

    this.#disconnectReason = reason;
    this.#phase = reason === "ended" ? "ended" : "disconnected";
    this.#options.onEvent?.({
      type: "left",
      reason,
      durationMs: joinedAt === null ? 0 : this.#now() - joinedAt,
    });
  }
}
