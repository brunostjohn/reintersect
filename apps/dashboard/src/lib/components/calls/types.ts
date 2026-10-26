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
  CallTrackMode,
  CallVoiceResolution,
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
  CallTrackMode,
  CallVoiceResolution,
};

export type CallParticipantKind = "member" | "guest" | "agent" | "external" | "voice";

export type CallConnectionQuality = "excellent" | "good" | "poor" | "lost";

export type CallViewerKind = "member" | "guest" | "external";

export type CallPanelTab = "chat" | "context" | "people";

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
  readonly roomDevice: boolean;
}

export interface CallVoiceSuggestion {
  readonly personId: string;
  readonly name: string;
}

export interface CallVoice {
  readonly deviceIdentity: string;
  readonly voiceIdentity: string;
  readonly index: number;
  readonly personId: string | null;
  readonly memberId: string | null;
  readonly name: string | null;
  readonly resolution: CallVoiceResolution;
  readonly confidence: number | null;
  readonly suggestion: CallVoiceSuggestion | null;
}

export interface CallTrackVoices {
  readonly deviceIdentity: string;
  readonly mode: CallTrackMode;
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

export type CallPromiseNudgeOutcome = "nudged" | "gone" | "failed";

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
  readonly voices: readonly CallTrackVoices[] | null;
  readonly speakers: readonly CallVoice[];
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

export interface CallDeviceIds {
  readonly audioinput: string | null;
  readonly videoinput: string | null;
  readonly audiooutput: string | null;
}

export interface CallMediaChoice {
  readonly mic: boolean;
  readonly cam: boolean;
  readonly deviceIds: CallDeviceIds;
}

export interface CallMenuModel {
  readonly ready: boolean;
  readonly pending: boolean;
  readonly live: boolean;
  readonly label: string;
  readonly startNew?: () => void;
  readonly schedule: (() => void) | undefined;
  readonly copyLink: (() => void) | undefined;
  readonly upcomingAt: number | null;
  readonly nowMs: number;
  request(request: { readonly skipPreview: boolean }): Promise<void>;
}
