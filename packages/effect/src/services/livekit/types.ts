import { Array, Option, Schema } from "effect";
import { TrackSource, TrackType } from "livekit-server-sdk";

export const LIVEKIT_TRACK_TYPE_AUDIO = TrackType.AUDIO;
export const LIVEKIT_TRACK_SOURCE_MICROPHONE = TrackSource.MICROPHONE;
export const LIVEKIT_PARTICIPANT_KIND_STANDARD = 0;

const NANOSECOND_THRESHOLD = 1e15;
const MILLISECOND_THRESHOLD = 1e12;

const Int64 = Schema.Union(Schema.Number, Schema.String, Schema.BigIntFromSelf);
export type LiveKitInt64 = Schema.Schema.Type<typeof Int64>;

export const LiveKitWebhookEventName = Schema.Literal(
  "room_started",
  "room_finished",
  "participant_joined",
  "participant_left",
  "participant_connection_aborted",
  "track_published",
  "track_unpublished",
  "ingress_started",
  "ingress_ended",
);
export type LiveKitWebhookEventName = Schema.Schema.Type<typeof LiveKitWebhookEventName>;

export const LiveKitWebhookRoomSchema = Schema.Struct({
  sid: Schema.String,
  name: Schema.String,
  numParticipants: Schema.optional(Schema.Number),
  metadata: Schema.optional(Schema.String),
});

export const LiveKitWebhookParticipantSchema = Schema.Struct({
  sid: Schema.String,
  identity: Schema.String,
  name: Schema.optional(Schema.String),
  kind: Schema.Number,
  attributes: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.String })),
  joinedAt: Schema.optional(Int64),
  disconnectReason: Schema.optional(Schema.Number),
});
export type LiveKitWebhookParticipant = Schema.Schema.Type<typeof LiveKitWebhookParticipantSchema>;

const LIVEKIT_DISCONNECT_REASON_NAMES = [
  "UNKNOWN_REASON",
  "CLIENT_INITIATED",
  "DUPLICATE_IDENTITY",
  "SERVER_SHUTDOWN",
  "PARTICIPANT_REMOVED",
  "ROOM_DELETED",
  "STATE_MISMATCH",
  "JOIN_FAILURE",
  "MIGRATION",
  "SIGNAL_CLOSE",
  "ROOM_CLOSED",
  "USER_UNAVAILABLE",
  "USER_REJECTED",
  "SIP_TRUNK_FAILURE",
  "CONNECTION_TIMEOUT",
  "MEDIA_FAILURE",
  "AGENT_ERROR",
] as const;

export const describeDisconnectReason = (code: number) =>
  Option.getOrElse(
    Array.get(LIVEKIT_DISCONNECT_REASON_NAMES, code),
    () => `UNKNOWN_REASON_${code}`,
  );

export const LiveKitWebhookTrackSchema = Schema.Struct({
  sid: Schema.String,
  type: Schema.Number,
  source: Schema.Number,
  muted: Schema.optional(Schema.Boolean),
});
export type LiveKitWebhookTrack = Schema.Schema.Type<typeof LiveKitWebhookTrackSchema>;

export const LiveKitWebhookEventSchema = Schema.Struct({
  event: LiveKitWebhookEventName,
  id: Schema.String,
  createdAt: Int64,
  room: Schema.optional(LiveKitWebhookRoomSchema),
  participant: Schema.optional(LiveKitWebhookParticipantSchema),
  track: Schema.optional(LiveKitWebhookTrackSchema),
});
export type LiveKitWebhookEvent = Schema.Schema.Type<typeof LiveKitWebhookEventSchema>;

export interface LiveKitRoom {
  readonly sid: string;
  readonly name: string;
  readonly numParticipants: number;
  readonly metadata: string;
  readonly createdAtMs: number | null;
}

export interface LiveKitParticipantTrack {
  readonly sid: string;
  readonly type: number;
  readonly source: number;
  readonly muted: boolean;
}

export interface LiveKitParticipant {
  readonly sid: string;
  readonly identity: string;
  readonly name: string;
  readonly kind: number;
  readonly metadata: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly joinedAtMs: number | null;
  readonly tracks: ReadonlyArray<LiveKitParticipantTrack>;
}

export interface LiveKitParticipantPermission {
  readonly canSubscribe?: boolean;
  readonly canPublish?: boolean;
  readonly canPublishData?: boolean;
  readonly canUpdateMetadata?: boolean;
  readonly hidden?: boolean;
}

export interface EnsureLiveKitRoomOptions {
  readonly name: string;
  readonly metadata?: string;
}

export type LiveKitTokenKind = "standard" | "agent";

export interface MintLiveKitTokenOptions {
  readonly identity: string;
  readonly name: string;
  readonly room: string;
  readonly canPublish: boolean;
  readonly canPublishData?: boolean;
  readonly canUpdateOwnMetadata?: boolean;
  readonly kind?: LiveKitTokenKind;
  readonly ttlSeconds: number;
  readonly attributes?: Readonly<Record<string, string>>;
  readonly metadata?: string;
}

export interface LiveKitParticipantTarget {
  readonly room: string;
  readonly identity: string;
}

export interface UpdateLiveKitParticipantOptions extends LiveKitParticipantTarget {
  readonly attributes?: Readonly<Record<string, string>>;
  readonly metadata?: string;
  readonly permission?: LiveKitParticipantPermission;
}

export interface SendLiveKitDataOptions {
  readonly room: string;
  readonly topic: string;
  readonly payload: unknown;
  readonly destinationIdentities?: ReadonlyArray<string>;
}

const positiveNumber = (value: LiveKitInt64 | undefined) => {
  if (value === undefined || value === "") return null;

  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;

  return numeric;
};

export const toEpochMs = (value: LiveKitInt64 | undefined) => {
  const numeric = positiveNumber(value);

  if (numeric === null) return null;
  if (numeric > NANOSECOND_THRESHOLD) return Math.floor(numeric / 1e6);
  if (numeric > MILLISECOND_THRESHOLD) return Math.floor(numeric);
  return Math.floor(numeric * 1000);
};

export const isMicrophoneAudioTrack = (track: Pick<LiveKitWebhookTrack, "type" | "source">) =>
  track.type === LIVEKIT_TRACK_TYPE_AUDIO && track.source === LIVEKIT_TRACK_SOURCE_MICROPHONE;

export const isStandardParticipant = (participant: Pick<LiveKitWebhookParticipant, "kind">) =>
  participant.kind === LIVEKIT_PARTICIPANT_KIND_STANDARD;
