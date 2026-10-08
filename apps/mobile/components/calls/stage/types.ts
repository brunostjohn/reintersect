import type { TrackReference } from "@livekit/react-native";
import type { CallNotJoinableReason } from "@reintersect/effect/errors";
import type { Data, Record } from "effect";

type CallPhase = "idle" | "connecting" | "connected" | "reconnecting" | "disconnected" | "ended";

export type CallDisconnectReason =
  | "left"
  | "removed"
  | "duplicate_identity"
  | "ended"
  | "connection_lost"
  | "token"
  | "unknown";

export type CallLeftVia =
  | "button"
  | "navigation"
  | "unload"
  | "removed"
  | "ended_by_host"
  | "ended_as_last_member"
  | "connection_lost";

export type CallParticipantKind = "member" | "guest" | "agent" | "external";

export type CallConnectionQuality = "excellent" | "good" | "poor" | "lost";

export type CameraFacing = "user" | "environment";

export type CallDeviceKind = "microphone" | "camera";

export interface CallMediaChoice {
  readonly mic: boolean;
  readonly cam: boolean;
}

export interface CallParticipantView {
  readonly identity: string;
  readonly kind: CallParticipantKind;
  readonly memberId: string | null;
  readonly roomName: string | null;
  readonly isLocal: boolean;
  readonly camera: TrackReference | null;
  readonly screen: TrackReference | null;
  readonly micEnabled: boolean;
  readonly isSpeaking: boolean;
  readonly quality: CallConnectionQuality;
}

export interface CallScreenShare {
  readonly identity: string;
  readonly track: TrackReference;
}

export interface LiveCallSnapshot {
  readonly phase: CallPhase;
  readonly disconnectReason: CallDisconnectReason | null;
  readonly joinedAtMs: number | null;
  readonly participants: readonly CallParticipantView[];
  readonly facing: CameraFacing;
}

export type LiveCallEvent =
  | { readonly type: "joined"; readonly participantCount: number }
  | { readonly type: "left"; readonly via: CallLeftVia; readonly durationMs: number }
  | {
      readonly type: "reconnectFinished";
      readonly outcome: "recovered" | "dropped";
      readonly durationMs: number;
    }
  | { readonly type: "deviceError"; readonly kind: CallDeviceKind };

export interface LiveCallConnectOptions extends CallMediaChoice {
  readonly url: string;
  readonly token: string;
}

export interface CallJoinGrant {
  readonly url: string;
  readonly token: string;
  readonly identity: string;
  readonly participantId: string;
  readonly roomName: string;
}

export type CallJoinOutcome = Data.TaggedEnum<{
  Granted: { readonly grant: CallJoinGrant };
  NotJoinable: { readonly reason: CallNotJoinableReason };
  AnotherCallLive: { readonly callId: string; readonly postId: string };
  Unavailable: Record.ReadonlyRecord<never, never>;
  ReadOnly: Record.ReadonlyRecord<never, never>;
  NetworkFailed: Record.ReadonlyRecord<never, never>;
}>;

export type LiveCallParticipantKind = "member" | "external";

export interface LiveCallAnalytics {
  readonly callId: string;
  readonly participantKind: LiveCallParticipantKind;
}

export interface LiveCallApi {
  readonly join: () => Promise<CallJoinOutcome>;
  readonly connected: (participantSid: string) => Promise<void>;
  readonly end: () => Promise<boolean>;
}

export interface CallOffRecordState {
  readonly byMemberId: string | null;
}

export interface CallEndControl {
  readonly offered: boolean;
  readonly primary: boolean;
  readonly alone: boolean;
}
