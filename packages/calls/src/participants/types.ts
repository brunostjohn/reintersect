import type { VoiceResolution } from "@reintersect/voice";
import type { CallSummary, CallSummaryHandles } from "#schema/summary";

export type SummaryHandleKind = "member" | "guest" | "agent" | "external" | "voice";

export type SummaryHandlePrefix = "m" | "g";

export interface SummaryHandleParticipant {
  readonly id: string;
  readonly kind: SummaryHandleKind;
  readonly firstJoinedAt: Date | number | null;
  readonly createdAt: Date | number;
  readonly memberId: string | null;
  readonly personId: string | null;
  readonly personMemberId: string | null;
}

export interface SummaryHandlesOptions {
  readonly participants: ReadonlyArray<SummaryHandleParticipant>;
  readonly speakerIds: ReadonlySet<string>;
}

export interface ResolveSummaryHandlesOptions extends SummaryHandlesOptions {
  readonly stored: CallSummaryHandles | undefined;
}

export interface HandleCreditParticipant {
  readonly id: string;
  readonly memberId: string | null;
  readonly personRootId: string | null;
}

export interface SummaryHandleCreditsOptions {
  readonly handles: ReadonlyMap<string, string>;
  readonly participants: ReadonlyArray<HandleCreditParticipant>;
}

export interface VoiceNumberParticipant {
  readonly id: string;
  readonly deviceParticipantId: string | null;
  readonly voiceIndex: number | null;
}

export interface ProbableParticipant {
  readonly id: string;
  readonly kind: SummaryHandleKind;
  readonly voiceResolution: VoiceResolution | null;
}

export interface SummarySegmentSpeaker {
  readonly seq: number;
  readonly participantId: string;
}

export interface SummaryProbableContext {
  readonly handles: ReadonlyMap<string, string>;
  readonly participants: ReadonlyArray<ProbableParticipant>;
  readonly segments: ReadonlyArray<SummarySegmentSpeaker>;
}

export interface SummaryItemProbableOptions extends SummaryProbableContext {
  readonly handle: string | null;
  readonly segmentSeqs: ReadonlyArray<number>;
}

export interface SummaryProbableRefsOptions extends SummaryProbableContext {
  readonly summary: CallSummary;
}
