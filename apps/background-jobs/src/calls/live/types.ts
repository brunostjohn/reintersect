import type {
  CallAgendaWire,
  CallEchoWire,
  CallListenerState,
  CallLiveItemKind,
  CallLiveItemWire,
  CallMomentWire,
  CallPreconnectCapture,
  CallTranscriptSegmentWire,
} from "@reintersect/effect/schema/callLive";
import type { TranscriptWord } from "@reintersect/voice";
import type { Effect, HashSet, Option, Stream } from "effect";
import type { RoomSessionError } from "./roomSession";

export type CallEcho = CallEchoWire;

export type CallMoment = CallMomentWire;

export interface LiveTranscriptSegment extends CallTranscriptSegmentWire {
  readonly participantId: string;
  readonly listenSessionId: string;
  readonly trackSid: string;
  readonly transcriptVersion: number;
  readonly memberId?: string | null;
}

export interface LiveTrack {
  readonly trackSid: string;
  readonly participantId: string;
  readonly participantIdentity: string;
  readonly name: string;
  readonly memberId?: string | null;
}

export interface LiveSegmentDraft extends LiveTrack {
  readonly id: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
  readonly confidence: number;
  readonly wordCount: number;
  readonly final: boolean;
  readonly words?: ReadonlyArray<TranscriptWord>;
}

export type TrackSocketState = "open" | "down";

export interface ListenerState {
  readonly tracks: HashSet.HashSet<string>;
  readonly downTracks: HashSet.HashSet<string>;
  readonly tracksSeen: HashSet.HashSet<string>;
  readonly pausedSinceMs: Option.Option<number>;
  readonly pausedMs: number;
  readonly published: CallListenerState;
  readonly deepgramDropReported: boolean;
}

export type RoomParticipantKind = "member" | "guest" | "external";

export interface RoomIdentity {
  readonly identity: string;
  readonly kind: RoomParticipantKind;
  readonly microphone: boolean;
}

export interface RoomPreconnect {
  readonly pcm: Int16Array;
  readonly capture: CallPreconnectCapture;
}

export interface TrackAudio {
  readonly subscribedAtMs: number;
  readonly sinceSubscribed: Stream.Stream<Int16Array>;
  readonly fromNow: Stream.Stream<Int16Array>;
  readonly release: Effect.Effect<void>;
}

export type RoomSessionEvent =
  | {
      readonly _tag: "trackSubscribed";
      readonly trackSid: string;
      readonly participantIdentity: string;
      readonly name: string;
      readonly audio: TrackAudio;
    }
  | { readonly _tag: "trackUnsubscribed"; readonly trackSid: string }
  | { readonly _tag: "trackMuted"; readonly trackSid: string }
  | { readonly _tag: "trackUnmuted"; readonly trackSid: string }
  | {
      readonly _tag: "participantConnected";
      readonly identity: string;
      readonly kind: RoomParticipantKind;
      readonly name: string;
      readonly attributes: Readonly<Record<string, string>>;
    }
  | {
      readonly _tag: "participantAttributesChanged";
      readonly identity: string;
      readonly attributes: Readonly<Record<string, string>>;
    }
  | { readonly _tag: "participantDisconnected"; readonly identity: string }
  | { readonly _tag: "recordChanged" }
  | { readonly _tag: "disconnected"; readonly reason: string };

export interface RoomPublishOptions {
  readonly topic: string;
  readonly payload: object;
  readonly destinationIdentities?: ReadonlyArray<string>;
}

export interface RoomSession {
  readonly events: Stream.Stream<RoomSessionEvent>;
  readonly publish: (options: RoomPublishOptions) => Effect.Effect<void, RoomSessionError>;
  readonly remoteIdentities: Effect.Effect<ReadonlyArray<RoomIdentity>>;
}

export interface RoomSessionConnectOptions {
  readonly url: string;
  readonly token: string;
}

export interface ListenerCall {
  readonly callId: string;
  readonly roomName: string;
  readonly organizationId: string;
  readonly teamId: string;
  readonly postId: string;
  readonly teamSlug: string;
  readonly createdByMemberId: string;
  readonly createdByUserId: string;
}

export interface ListeningCall extends Omit<ListenerCall, "teamId" | "postId" | "teamSlug"> {
  readonly circle: Option.Option<ListenerCall>;
}

export interface OpenedListenSession {
  readonly runId: string;
  readonly sessionId: string;
  readonly transcriptVersion: number;
  readonly timelineOriginMs: number;
  readonly nextSeq: number;
  readonly startedAtMs: number;
}

export interface OffRecordState {
  readonly since: number;
  readonly byName: string | null;
}

export interface OffRecordWatch {
  readonly current: Effect.Effect<Option.Option<OffRecordState>>;
  readonly offRecord: Effect.Effect<boolean>;
  readonly onRecord: Effect.Effect<void>;
  readonly wentOffRecord: Effect.Effect<void>;
  readonly recheck: Effect.Effect<void>;
}

export interface SegmentWriter {
  readonly offer: (draft: LiveSegmentDraft) => Effect.Effect<void>;
  readonly flush: Effect.Effect<void>;
  readonly segmentCount: Effect.Effect<number>;
}

export interface OnLiveSegmentOptions {
  readonly callId: string;
  readonly organizationId: string;
  readonly teamId: string;
  readonly postId: string;
  readonly teamSlug: string;
  readonly transcriptVersion: number;
  readonly createdByMemberId: string;
  readonly createdByUserId: string;
  readonly segment: LiveTranscriptSegment;
  readonly window: ReadonlyArray<LiveTranscriptSegment>;
}

export interface CircleMember {
  readonly memberId: string;
  readonly firstName: string;
  readonly lastName?: string;
  readonly name: string;
  readonly inCircle: boolean;
}

export interface RoomAwayIdentity {
  readonly identity: string;
  readonly untilMs: number;
}

export interface AwayTracker {
  readonly update: (
    identity: string,
    attributes: Readonly<Record<string, string>>,
  ) => Effect.Effect<void>;
  readonly leave: (identity: string) => Effect.Effect<void>;
  readonly snapshot: Effect.Effect<ReadonlyArray<RoomAwayIdentity>>;
}

export interface GroundedMinuteItem {
  readonly id: string;
  readonly kind: CallLiveItemKind;
  readonly text: string;
  readonly quote: string;
  readonly seq: number;
  readonly atMs: number;
  readonly transcriptVersion: number;
  readonly speakerParticipantId: string;
  readonly ownerParticipantId: Option.Option<string>;
  readonly addresseeMemberId: Option.Option<string>;
  readonly addresseePersonId: Option.Option<string>;
  readonly addresseeParticipantId: Option.Option<string>;
}

export interface MinuteAgendaCoverage {
  readonly itemId: string;
  readonly quote: string;
  readonly seq: number;
}

export interface MinutePass {
  readonly headline: Option.Option<string>;
  readonly topics: ReadonlyArray<string>;
  readonly items: ReadonlyArray<GroundedMinuteItem>;
  readonly covered: ReadonlyArray<MinuteAgendaCoverage>;
}

export interface OnLiveMinuteOptions {
  readonly call: ListenerCall;
  readonly nowMs: number;
  readonly segments: ReadonlyArray<LiveTranscriptSegment>;
  readonly moments: ReadonlyArray<CallMoment>;
  readonly headline: Option.Option<string>;
  readonly pass: Option.Option<MinutePass>;
  readonly present: ReadonlyArray<RoomIdentity>;
  readonly away: ReadonlyArray<RoomAwayIdentity>;
}

export interface ConfirmMinuteItemsOptions {
  readonly call: ListenerCall;
  readonly nowMs: number;
  readonly items: ReadonlyArray<GroundedMinuteItem>;
  readonly remembering: boolean;
}

export interface OnGuestJoinedOptions {
  readonly call: ListenerCall;
  readonly identity: string;
  readonly participantId: string;
  readonly name: string;
  readonly email: string | null;
  readonly verified: boolean;
}

export interface LiveMinuteOutcome {
  readonly echoes: ReadonlyArray<CallEcho>;
  readonly agenda: Option.Option<CallAgendaWire>;
  readonly items: ReadonlyArray<CallLiveItemWire>;
}

export interface CallLiveHooksShape {
  readonly onSegment: (options: OnLiveSegmentOptions) => Effect.Effect<Option.Option<CallEcho>>;
  readonly onMinute: (options: OnLiveMinuteOptions) => Effect.Effect<LiveMinuteOutcome>;
  readonly onGuestJoined: (options: OnGuestJoinedOptions) => Effect.Effect<Option.Option<CallEcho>>;
}

export type ListenerExitReason =
  | "call_ended"
  | "room"
  | "room_empty"
  | "worker_shutdown"
  | "lease_lost"
  | "internal";

export interface ListenerRedispatch {
  readonly dispatchedAtMs: number;
  readonly delayMs: number;
}
