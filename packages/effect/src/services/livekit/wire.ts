import type { ParticipantInfo, Room } from "livekit-server-sdk";
import type { LiveKitParticipant, LiveKitRoom } from "./types";
import { toEpochMs } from "./types";

interface ProtoJsonMessage {
  toJson(options?: { enumAsInteger?: boolean; emitDefaultValues?: boolean }): unknown;
}

export const toProtoJson = (message: ProtoJsonMessage) =>
  message.toJson({ enumAsInteger: true, emitDefaultValues: true });

export const toLiveKitRoom = (room: Room): LiveKitRoom => ({
  sid: room.sid,
  name: room.name,
  numParticipants: room.numParticipants,
  metadata: room.metadata,
  createdAtMs: toEpochMs(room.creationTimeMs || room.creationTime),
});

export const toLiveKitParticipant = (participant: ParticipantInfo): LiveKitParticipant => ({
  sid: participant.sid,
  identity: participant.identity,
  name: participant.name,
  kind: participant.kind,
  metadata: participant.metadata,
  attributes: { ...participant.attributes },
  joinedAtMs: toEpochMs(participant.joinedAtMs || participant.joinedAt),
  tracks: participant.tracks.map((track) => ({
    sid: track.sid,
    type: track.type,
    source: track.source,
    muted: track.muted,
  })),
});
