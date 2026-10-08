import type { DisconnectReason, Room, RoomEventCallbacks } from "livekit-client";
import type { CallDisconnectReason } from "@/components/calls/stage/types";
import { Schema } from "effect";

const REFRESH_EVENTS = [
  "participantConnected",
  "participantDisconnected",
  "participantNameChanged",
  "participantAttributesChanged",
  "trackSubscribed",
  "trackUnsubscribed",
  "trackMuted",
  "trackUnmuted",
  "localTrackPublished",
  "localTrackUnpublished",
  "activeSpeakersChanged",
  "connectionQualityChanged",
] as const satisfies ReadonlyArray<keyof RoomEventCallbacks>;

const DISCONNECT_REASONS = new Map<number, CallDisconnectReason>([
  [1, "left"],
  [2, "duplicate_identity"],
  [3, "connection_lost"],
  [4, "removed"],
  [5, "ended"],
  [6, "connection_lost"],
  [7, "connection_lost"],
  [8, "connection_lost"],
  [9, "connection_lost"],
  [10, "ended"],
  [14, "connection_lost"],
  [15, "connection_lost"],
]);

const isUnauthorized = Schema.is(Schema.Struct({ status: Schema.Literal(401, 403) }));

export const toDisconnectReason = (reason: DisconnectReason | undefined) =>
  (reason === undefined ? undefined : DISCONNECT_REASONS.get(reason)) ?? "unknown";

export const connectFailureReason = (error: unknown): CallDisconnectReason =>
  isUnauthorized(error) ? "token" : "connection_lost";

export interface RoomHandlers {
  readonly refresh: () => void;
  readonly reconnecting: () => void;
  readonly reconnected: () => void;
  readonly disconnected: (reason: DisconnectReason | undefined) => void;
}

export const bindRoomEvents = (room: Room, handlers: RoomHandlers) => {
  const cleanups: Array<() => void> = [];

  const on = <E extends keyof RoomEventCallbacks>(event: E, handler: RoomEventCallbacks[E]) => {
    room.on(event, handler);
    cleanups.push(() => room.off(event, handler));
  };

  for (const event of REFRESH_EVENTS) on(event, handlers.refresh);

  on("reconnecting", handlers.reconnecting);
  on("reconnected", handlers.reconnected);
  on("disconnected", handlers.disconnected);

  return () => {
    for (const cleanup of cleanups) cleanup();
  };
};
