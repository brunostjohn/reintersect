import type { CallChatMessageInvalidReason } from "@reintersect/effect/errors";
import type {
  CallAgendaItemKind,
  CallChatCustomEmoji,
  CallDoItState,
  CallEchoAction,
  CallEchoKind,
  CallListenerState,
  CallLiveItemKind,
  CallLiveItemStatus,
} from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { Track } from "livekit-client";

export type {
  CallAgendaItemKind,
  CallChatCustomEmoji,
  CallDoItState,
  CallEchoAction,
  CallEchoKind,
  CallListenerState,
  CallLiveItemKind,
  CallLiveItemStatus,
};

export type CallParticipantKind = "member" | "guest" | "agent" | "external";

export type CallConnectionQuality = "excellent" | "good" | "poor" | "lost";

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

export type CallViewerKind = "member" | "guest" | "external";

export type GuestLobbyStatus = "scheduled" | "lobby" | "joinable" | "ended" | "removed";

export type CallDeviceKind = "audioinput" | "videoinput" | "audiooutput";

export type CallPanelTab = "chat" | "context" | "people";

export type NoiseFilterState = "on" | "off" | "unsupported";

export interface CallParticipantView {
  readonly identity: string;
  readonly name: string;
  readonly kind: CallParticipantKind;
  readonly memberId: string | null;
  readonly image: string | null;
  readonly imageTransformedAt: number | null;
  readonly imageSrcset: string | undefined;
  readonly isLocal: boolean;
  readonly cameraTrack: Track | null;
  readonly screenTrack: Track | null;
  readonly micTrack: Track | null;
  readonly screenAudioTrack: Track | null;
  readonly micEnabled: boolean;
  readonly camEnabled: boolean;
  readonly isSpeaking: boolean;
  readonly quality: CallConnectionQuality;
  readonly awayUntilMs: number | null;
}

export interface CallChatAuthor {
  readonly participantId: string;
  readonly kind: CallParticipantKind;
  readonly memberId: string | null;
  readonly name: string;
  readonly image: string | null;
  readonly imageTransformedAt: number | null;
}

export interface CallChatReaction {
  readonly emoji: string;
  readonly count: number;
  readonly identities: readonly string[];
}

export interface CallChatReactionChange {
  readonly messageId: string;
  readonly identity: string;
  readonly emoji: string;
  readonly action: "added" | "removed";
  readonly customEmoji: readonly CallChatCustomEmoji[];
}

export interface CallChatMessage extends CallChatAuthor {
  readonly id: string;
  readonly workspaceName?: string;
  readonly body: JSONContent;
  readonly reactions: readonly CallChatReaction[];
  readonly customEmoji?: readonly CallChatCustomEmoji[];
  readonly createdAt: number;
  readonly pending?: boolean;
  readonly failed?: boolean;
  readonly refusedReason?: CallChatMessageInvalidReason;
}

export interface CallDevices {
  readonly audioinput: readonly MediaDeviceInfo[];
  readonly videoinput: readonly MediaDeviceInfo[];
  readonly audiooutput: readonly MediaDeviceInfo[];
  readonly active: Readonly<Record<CallDeviceKind, string | null>>;
}

export interface CallDeviceIds {
  readonly audioinput: string | null;
  readonly videoinput: string | null;
  readonly audiooutput: string | null;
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

export interface CallTranscriptLine {
  readonly id: string;
  readonly seq: number;
  readonly participantIdentity: string;
  readonly name: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
  readonly final: boolean;
}

export interface CallRewindLine {
  readonly id: string;
  readonly participantIdentity: string;
  readonly name: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly segments: readonly CallTranscriptLine[];
}

export interface CallEcho {
  readonly id: string;
  readonly kind: CallEchoKind;
  readonly text: string;
  readonly quote: string | null;
  readonly permalink: string | null;
  readonly observedAt: number;
  readonly sourceLabel: string | null;
  readonly memberId: string | null;
  readonly action: CallEchoAction | null;
  readonly atMs: number | null;
}

export type CallMomentKind = "agreement" | "promise" | "mention" | "note" | "request";

export interface CallMoment {
  readonly id: string;
  readonly kind: CallMomentKind;
  readonly atMs: number;
  readonly seq: number;
  readonly participantIdentity: string;
  readonly name: string;
  readonly text: string;
  readonly mentionedMemberId: string | null;
}

export interface CallHeadline {
  readonly text: string;
  readonly atMs: number;
}

export interface CallAwayState {
  readonly untilMs: number;
  readonly sinceMs: number;
}

export interface CallLiveItem {
  readonly id: string;
  readonly kind: CallLiveItemKind;
  readonly status: CallLiveItemStatus;
  readonly text: string;
  readonly quote: string;
  readonly seq: number;
  readonly atMs: number;
  readonly speakerIdentity: string;
  readonly speakerName: string;
  readonly ownerParticipantId: string | null;
  readonly ownerIdentity: string | null;
  readonly ownerName: string | null;
  readonly ownerMemberId: string | null;
  readonly addresseeMemberId: string | null;
  readonly addresseeName: string | null;
  readonly reachesAt: number | null;
  readonly createdAt: number;
}

export interface CallTopics {
  readonly revision: number;
  readonly topics: readonly string[];
}

export interface CallReassignTarget {
  readonly identity: string;
  readonly name: string;
}

export interface CallCatchUpLine {
  readonly id: string;
  readonly kind: CallLiveItemKind;
  readonly text: string;
  readonly name: string;
  readonly atMs: number;
  readonly seq: number;
  readonly mine: boolean;
}

export interface CallCatchUp {
  readonly headline: CallHeadline | null;
  readonly lines: readonly CallCatchUpLine[];
  readonly listened: boolean;
}

export type CallNudgeOutcome = "sent" | "already" | "failed";

export type CallPromiseKeepOutcome = "kept" | "gone" | "failed";

export interface CallAgendaItem {
  readonly id: string;
  readonly kind: CallAgendaItemKind;
  readonly text: string;
  readonly sourceLabel: string;
  readonly permalink: string | null;
  readonly memberId: string | null;
  readonly coveredAt: number | null;
  readonly coveredQuote: string | null;
  readonly coveredSeq: number | null;
}

export interface CallAgenda {
  readonly builtAt: number;
  readonly items: readonly CallAgendaItem[];
}

export interface CallDoIt {
  readonly echoId: string;
  readonly memberId: string;
  readonly name: string;
  readonly conversationId: string;
  readonly task: string;
  readonly state: CallDoItState;
  readonly summary: string | null;
  readonly startedAt: number;
  readonly finishedAt: number | null;
}

export type DoItStart = "started" | "taken" | "noModel" | "failed";

export interface CallLiveState {
  readonly listener: CallListenerState;
  readonly echoes: readonly CallEcho[];
  readonly headline: CallHeadline | null;
  readonly moments: readonly CallMoment[];
  readonly agenda: CallAgenda | null;
  readonly doIts: readonly CallDoIt[];
  readonly items: readonly CallLiveItem[];
  readonly topics: CallTopics | null;
  readonly offRecordSince: number | null;
}

export interface CallOffRecord {
  readonly since: number;
  readonly byName: string | null;
}

export interface CallContextTabArgs {
  readonly memberIds: readonly string[];
  readonly echoes: readonly CallEcho[];
  readonly agenda: CallAgenda | null;
  readonly doIts?: readonly CallDoIt[];
  readonly nudge?: (memberId: string) => Promise<CallNudgeOutcome>;
  readonly doIt?: (echo: CallEcho) => Promise<DoItStart>;
  readonly doItBlocked?: boolean;
  readonly items?: readonly CallLiveItem[];
  readonly topicsRevision?: number | null;
  readonly viewerMemberId?: string | null;
  readonly reassignTargets?: readonly CallReassignTarget[];
  readonly dismissItem?: (itemId: string) => Promise<void>;
  readonly reassignItem?: (itemId: string, identity: string) => Promise<void>;
  readonly doItItem?: (item: CallLiveItem) => Promise<DoItStart>;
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

export interface CallEndControl {
  readonly offered: boolean;
  readonly primary: boolean;
  readonly alone: boolean;
  readonly pending: boolean;
}

export interface CallMeta {
  readonly circleEmoji: string;
  readonly circleName: string;
  readonly conversationTitle: string;
  readonly subtitle?: string;
}

export interface CallProfile {
  readonly name: string;
  readonly image: string | null;
  readonly imageTransformedAt: number | null;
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

export interface CallPresencePerson {
  readonly id: string;
  readonly name: string;
}

export interface CallPresence {
  readonly people: readonly CallPresencePerson[];
  readonly count: number;
}

export interface CallMediaChoice {
  readonly mic: boolean;
  readonly cam: boolean;
  readonly deviceIds: CallDeviceIds;
}

export interface CallPresentPerson {
  readonly identity: string;
  readonly name: string;
  readonly kind: CallParticipantKind;
  readonly image: string | null;
  readonly imageTransformedAt: number | null;
}

export interface GuestCallState {
  readonly status: GuestLobbyStatus;
  readonly scheduledFor: number | null;
  readonly presentCount: number;
  readonly present: readonly CallPresentPerson[];
}

export interface GuestEntryDetails {
  readonly name: string;
  readonly email: string;
}

export type GuestJoinResult =
  | { readonly url: string; readonly token: string; readonly identity: string }
  | { readonly lobby: true };

export interface GuestCallApi {
  enter(details: GuestEntryDetails): Promise<{ credential: string; participantId: string }>;
  state(credential: string): Promise<GuestCallState>;
  join(credential: string): Promise<GuestJoinResult>;
}
