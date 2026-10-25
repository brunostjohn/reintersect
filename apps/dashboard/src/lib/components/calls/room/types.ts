import type { JSONContent } from "@tiptap/core";
import type { Track } from "livekit-client";
import type {
  CallAgenda,
  CallAwayState,
  CallCatchUp,
  CallChatMessage,
  CallChatReaction,
  CallConnectionQuality,
  CallDeviceIds,
  CallDoIt,
  CallEcho,
  CallHeadline,
  CallListenerState,
  CallLiveItem,
  CallLiveState,
  CallMoment,
  CallNudgeOutcome,
  CallOffRecord,
  CallParticipantView,
  CallProfile,
  CallTopics,
  CallTrackVoices,
  CallTranscriptLine,
  CallViewerKind,
  CallVoice,
} from "$lib/components/calls/types";
import type { NoiseFilterLoader, RoomFactory } from "./roomFactory";
import type { PreparedMicrophone } from "./roomMicrophone";

export type CallPhase =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "ended";

export type CallDisconnectReason =
  | "left"
  | "removed"
  | "duplicate_identity"
  | "ended"
  | "connection_lost"
  | "token"
  | "unknown";

export type CallDeviceKind = "audioinput" | "videoinput" | "audiooutput";

export type NoiseFilterState = "on" | "off" | "unsupported";

export interface CallDevices {
  readonly audioinput: readonly MediaDeviceInfo[];
  readonly videoinput: readonly MediaDeviceInfo[];
  readonly audiooutput: readonly MediaDeviceInfo[];
  readonly active: Readonly<Record<CallDeviceKind, string | null>>;
}

export interface CallLocalState {
  readonly identity: string;
  readonly micEnabled: boolean;
  readonly camEnabled: boolean;
  readonly screenShareEnabled: boolean;
  readonly isSpeaking: boolean;
  readonly noiseFilter: NoiseFilterState;
}

export interface CallCapabilities {
  readonly screenShare: boolean;
  readonly speakerSelect: boolean;
  readonly noiseFilter: boolean;
}

export interface CallScreenShare {
  readonly identity: string;
  readonly track: Track;
}

export interface CallSystemNotice {
  readonly kind: "capWarning";
  readonly minutes: number;
}

export interface CallDeviceError {
  readonly kind: CallDeviceKind | null;
  readonly name: string;
}

export interface CallRoomView {
  readonly phase: CallPhase;
  readonly participants: readonly CallParticipantView[];
  readonly local: CallLocalState;
  readonly devices: CallDevices;
  readonly chat: readonly CallChatMessage[];
  readonly screenShare: CallScreenShare | null;
  readonly pinnedIdentity: string | null;
  readonly canPlaybackAudio: boolean;
  readonly connectionQuality: CallConnectionQuality;
  readonly disconnectReason: CallDisconnectReason | null;
  readonly joinedAtMs: number | null;
  readonly systemNotice: CallSystemNotice | null;
  readonly deviceError: CallDeviceError | null;
  readonly capabilities: CallCapabilities;
  readonly transcript: readonly CallTranscriptLine[];
  readonly echoes: readonly CallEcho[];
  readonly listener: CallListenerState | null;
  readonly seededEchoIds: ReadonlySet<string>;
  readonly headline: CallHeadline | null;
  readonly moments: readonly CallMoment[];
  readonly agenda: CallAgenda | null;
  readonly doIts: readonly CallDoIt[];
  readonly items: readonly CallLiveItem[];
  readonly topics: CallTopics | null;
  readonly voices: readonly CallVoice[];
  readonly trackModes: readonly CallTrackVoices[] | null;
  readonly roomDevice: boolean;
  readonly micSubscribed: boolean;
  readonly timelineOriginMs: number | null;
  readonly away: CallAwayState | null;
  readonly returnedCatchUp: CallCatchUp | null;
  readonly offRecord: CallOffRecord | null;
  dismissItem(itemId: string): Promise<void>;
  reassignItem(itemId: string, identity: string): Promise<void>;
  toggleMic(): Promise<void>;
  toggleCamera(): Promise<void>;
  toggleScreenShare(): Promise<void>;
  switchDevice(kind: CallDeviceKind, deviceId: string): Promise<void>;
  startAudio(): Promise<void>;
  pin(identity: string | null): void;
  sendChat(body: JSONContent): Promise<boolean>;
  retryChat(id: string): Promise<void>;
  reactChat(messageId: string, emoji: string): Promise<void>;
  setNoiseFilter(on: boolean): Promise<void>;
  dismissSystemNotice(): void;
  dismissCatchUp(): void;
  stepOut(untilMs: number): void;
  comeBack(): void;
  readonly nudge: ((memberId: string) => Promise<CallNudgeOutcome>) | undefined;
  setOffRecord(offRecord: boolean): Promise<void>;
}

export interface CallCredentials {
  readonly url: string;
  readonly token: string;
  readonly participantId?: string;
}

export interface CallConnectOptions extends CallCredentials {
  readonly mic: boolean;
  readonly cam: boolean;
  readonly deviceIds: CallDeviceIds;
  readonly microphone?: PreparedMicrophone;
}

export interface PreconnectCapture {
  readonly pcm: Int16Array;
  readonly durationMs: number;
}

export interface PreconnectRecording {
  readonly isRecording: () => boolean;
  readonly finish: () => Promise<PreconnectCapture | null>;
  readonly discard: () => void;
}

export interface PreconnectUpload extends PreconnectCapture {
  readonly rttMs: number;
}

export interface PreconnectApi {
  start(): Promise<void>;
  upload(upload: PreconnectUpload): Promise<void>;
}

export interface CallRoomApi {
  sendChat(body: JSONContent): Promise<CallChatMessage>;
  reactChat(messageId: string, emoji: string): Promise<readonly CallChatReaction[]>;
  loadChatHistory(): Promise<CallChatMessage[]>;
  connected(participantSid: string): Promise<void>;
  loadLive?(): Promise<CallLiveState | null>;
  nudge?(memberId: string): Promise<CallNudgeOutcome>;
  setOffRecord?(offRecord: boolean): Promise<void>;
  dismissItem?(itemId: string): Promise<void>;
  reassignItem?(itemId: string, identity: string): Promise<void>;
  readonly preconnect?: PreconnectApi;
}

export type CallRoomEvent =
  | { readonly type: "joined"; readonly participantCount: number }
  | { readonly type: "left"; readonly reason: CallDisconnectReason; readonly durationMs: number }
  | {
      readonly type: "reconnectFinished";
      readonly outcome: "reconnected" | "failed";
      readonly durationMs: number;
    }
  | { readonly type: "audioUnblocked" }
  | { readonly type: "screenShareToggled"; readonly enabled: boolean }
  | { readonly type: "steppedOut"; readonly minutes: number }
  | { readonly type: "returned"; readonly awaySeconds: number };

export interface CallRoomOptions {
  readonly factory: RoomFactory;
  readonly profiles: () => ReadonlyMap<string, CallProfile>;
  readonly api: CallRoomApi;
  readonly selfKind: CallViewerKind;
  readonly onEvent?: (event: CallRoomEvent) => void;
  readonly noiseFilter?: NoiseFilterLoader;
  readonly now?: () => number;
  readonly timelineOriginMs?: () => number | null;
  readonly memberWorkspace?: () => string | null;
  readonly roomDevice?: boolean;
}

export interface CallLiveStoreOptions {
  readonly api: Pick<CallRoomApi, "loadLive" | "dismissItem" | "reassignItem">;
  readonly participants: () => readonly CallParticipantView[];
}

export interface CallNamePerspective {
  readonly memberWorkspace: string | null;
  readonly homeWorkspace: string | null;
}
