import type { Option } from "effect";
import type { CallDebrief } from "#schema/debrief";
import type { CallSummary } from "#schema/summary";

export type CallDebriefCandidateGroup =
  | "fact"
  | "promise"
  | "commitment"
  | "continuity"
  | "consistency";

export interface CallDebriefReplacement {
  readonly text: string;
  readonly onThisCall: boolean;
}

export interface CallDebriefCandidate {
  readonly alias: string;
  readonly memoryId: string;
  readonly group: CallDebriefCandidateGroup;
  readonly text: string;
  readonly sourceLabel: string;
  readonly observedOn: string;
  readonly dueOn: string | null;
  readonly overdue: boolean;
  readonly replacedBy: CallDebriefReplacement | null;
  readonly company: string | null;
}

export interface CallDebriefParticipant {
  readonly handle: string;
  readonly name: string;
  readonly kind: "member" | "guest";
}

export interface CallDebriefSegment {
  readonly seq: number;
  readonly speaker: string;
  readonly startMs: number;
  readonly text: string;
}

export interface CallDebriefReply {
  readonly authorName: string;
  readonly createdAtMs: number;
  readonly text: string;
}

export interface CallDebriefConversation {
  readonly title: string;
  readonly body: string;
  readonly replies: readonly CallDebriefReply[];
}

export interface CallDebriefCounterpart {
  readonly name: string;
  readonly contacts: readonly string[];
}

export interface CallDebriefPromptInput {
  readonly circleName: string;
  readonly callTitle: string;
  readonly callDate: string;
  readonly today: string;
  readonly conversation: CallDebriefConversation;
  readonly participants: readonly CallDebriefParticipant[];
  readonly counterparts: readonly CallDebriefCounterpart[];
  readonly summary: CallSummary;
  readonly segments: readonly CallDebriefSegment[];
  readonly candidates: readonly CallDebriefCandidate[];
  readonly consistencyEnabled: boolean;
}

export interface PreparedCallDebriefPrompt {
  readonly prompt: string;
  readonly segmentSeqs: readonly number[];
  readonly tokenEstimate: number;
}

export type CallDebriefDropReason =
  | "empty_text"
  | "too_long"
  | "too_many_sentences"
  | "judgment"
  | "missing_cite"
  | "unknown_cite"
  | "no_memory_cite"
  | "invalid_target"
  | "consistency_unsupported"
  | "duplicate_target"
  | "duplicate_memory"
  | "over_capacity"
  | "invalid";

export interface CallDebriefDrop {
  readonly line: "lede" | "annotation";
  readonly index: number;
  readonly reason: CallDebriefDropReason;
}

export interface CallDebriefValidation {
  readonly debrief: Option.Option<CallDebrief>;
  readonly drops: readonly CallDebriefDrop[];
}
