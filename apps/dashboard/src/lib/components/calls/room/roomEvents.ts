import type {
  DisconnectReason,
  LocalTrackPublication,
  Room,
  RoomEventCallbacks,
} from "livekit-client";

const REFRESH_EVENTS = [
  "participantConnected",
  "participantDisconnected",
  "participantNameChanged",
  "participantAttributesChanged",
  "trackSubscribed",
  "trackUnsubscribed",
  "trackMuted",
  "trackUnmuted",
  "localTrackUnpublished",
  "activeSpeakersChanged",
  "connectionQualityChanged",
] as const satisfies ReadonlyArray<keyof RoomEventCallbacks>;

export interface CallRoomHandlers {
  readonly refresh: () => void;
  readonly localPublished: (publication: LocalTrackPublication) => void;
  readonly localSubscribed: (publication: LocalTrackPublication) => void;
  readonly reconnecting: () => void;
  readonly reconnected: () => void;
  readonly disconnected: (reason: DisconnectReason | undefined) => void;
  readonly devicesChanged: () => void;
  readonly deviceError: (error: Error, kind: MediaDeviceKind | undefined) => void;
  readonly playbackChanged: (playing: boolean) => void;
  readonly data: (payload: Uint8Array, topic: string | undefined) => void;
}

export const bindRoomEvents = (room: Room, handlers: CallRoomHandlers) => {
  const cleanups: Array<() => void> = [];

  const on = <E extends keyof RoomEventCallbacks>(event: E, handler: RoomEventCallbacks[E]) => {
    room.on(event, handler);
    cleanups.push(() => room.off(event, handler));
  };

  for (const event of REFRESH_EVENTS) on(event, handlers.refresh);

  on("localTrackPublished", handlers.localPublished);
  on("localTrackSubscribed", handlers.localSubscribed);
  on("reconnecting", handlers.reconnecting);
  on("reconnected", handlers.reconnected);
  on("disconnected", handlers.disconnected);
  on("mediaDevicesChanged", handlers.devicesChanged);
  on("activeDeviceChanged", handlers.devicesChanged);
  on("mediaDevicesError", handlers.deviceError);
  on("audioPlaybackChanged", handlers.playbackChanged);
  on("dataReceived", (payload, _participant, _kind, topic) => handlers.data(payload, topic));

  return () => {
    for (const cleanup of cleanups) cleanup();
  };
};
